#!/usr/bin/env python3
"""Import a Sensor Logger JSON export through POST /api/ingest.

    python3 tools/import_export.py ~/Downloads/ride.json

Safe to repeat: the session id is derived from the recording, and the API ignores
readings it already has.
"""

import argparse
import json
import math
import sys
import time
import urllib.error
import urllib.request
import uuid
from datetime import datetime
from pathlib import Path

MOTION_SENSORS = {
    "accelerometer",
    "gyroscope",
    "magnetometer",
    "gravity",
    "totalacceleration",
    "accelerometeruncalibrated",
    "gyroscopeuncalibrated",
    "magnetometeruncalibrated",
}
NOT_VALUES = {"sensor", "time", "seconds_elapsed"}
BATCH_SIZE = 5000  # about 1 MB of JSON; axum rejects bodies over 2 MB
ATTEMPTS = 4


class ImportFailed(Exception):
    pass


def parse_value(key, value):
    """The export writes every value as a string; a push has real numbers and booleans."""
    if key == "text" or not isinstance(value, str):
        return value
    if value in ("true", "false"):
        return value == "true"
    try:
        number = float(value)
    except ValueError:
        return value
    return number if math.isfinite(number) else None


def to_reading(row):
    values = {
        key: parse_value(key, value)
        for key, value in row.items()
        if key not in NOT_VALUES and (value != "" or key == "text")
    }
    reading = {"name": row["sensor"].lower(), "time": int(row["time"]), "values": values}
    if reading["name"] in MOTION_SENSORS and "accuracy" in values:
        accuracy = values.pop("accuracy")
        if isinstance(accuracy, float) and accuracy.is_integer():
            reading["accuracy"] = int(accuracy)
    return reading


def load_export(path):
    try:
        rows = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        raise ImportFailed(f"cannot read {path}: {e}") from e
    if not isinstance(rows, list) or not all(isinstance(row, dict) for row in rows):
        raise ImportFailed("not a Sensor Logger JSON export: expected a list of readings")

    metadata = {}
    readings = []
    unreadable = 0
    for row in rows:
        if row.get("sensor") == "Metadata":
            metadata = row
            continue
        try:
            readings.append(to_reading(row))
        except (KeyError, ValueError, TypeError, AttributeError):
            unreadable += 1

    if not readings:
        raise ImportFailed("the export has no readings")
    # The API keeps the first label it gets, so the earliest annotation must be sent first
    readings.sort(key=lambda reading: reading["time"])
    return metadata, readings, unreadable


def request(url, body=None):
    data = None if body is None else json.dumps(body, allow_nan=False).encode()
    req = urllib.request.Request(url, data, {"Content-Type": "application/json"})
    for attempt in range(1, ATTEMPTS + 1):
        try:
            with urllib.request.urlopen(req, timeout=30) as response:
                return response.read()
        except urllib.error.HTTPError as e:
            error = f"HTTP {e.code}: {e.read(500).decode(errors='replace')}"
            if e.code < 500 and e.code != 408:
                raise ImportFailed(f"{url}: {error}") from e
        except OSError as e:
            error = str(e)
        if attempt < ATTEMPTS:
            time.sleep(2 ** (attempt - 1))
    raise ImportFailed(f"{url}: {error}")


def get_sessions(base_url):
    return [
        session
        for hidden in ("false", "true")
        for session in json.loads(request(f"{base_url}/api/sessions?hidden={hidden}"))["sessions"]
    ]


def check_overlap(sessions, session_id, readings):
    start, end = readings[0]["time"] / 1e9, readings[-1]["time"] / 1e9
    for session in sessions:
        first = datetime.fromisoformat(session["first_reading"]).timestamp()
        last = datetime.fromisoformat(session["last_reading"]).timestamp()
        if session["session_id"] != session_id and first <= end and last >= start:
            raise ImportFailed(
                f"session {session['session_id']} ({session['label'] or 'no label'}) covers the same "
                "time, so this recording is probably stored already. Use --session-id to add to "
                "that session, or --force to import it as a separate one"
            )


def run(args):
    metadata, readings, unreadable = load_export(args.file)
    device_id = metadata.get("device id")
    started = metadata.get("recording epoch time")
    if not device_id or not started:
        raise ImportFailed("the export has no Metadata entry with a device id and recording time")

    session_id = args.session_id or str(
        uuid.uuid5(uuid.NAMESPACE_URL, f"sensor-logger:{device_id}:{started}")
    )
    base_url = args.url.rstrip("/")
    if not args.force:
        check_overlap(get_sessions(base_url), session_id, readings)

    print(f"Session {session_id}: {len(readings)} readings")
    if unreadable:
        print(f"Skipped {unreadable} entries without a valid sensor or time", file=sys.stderr)

    for message_id, offset in enumerate(range(0, len(readings), BATCH_SIZE), start=1):
        batch = readings[offset : offset + BATCH_SIZE]
        request(
            f"{base_url}/api/ingest",
            {
                "messageId": message_id,
                "sessionId": session_id,
                "deviceId": device_id,
                "payload": batch,
            },
        )
        print(f"\r{offset + len(batch)}/{len(readings)} sent", end="", flush=True)
    print()

    # The API answers 200 even when it skips readings, so compare with what the session holds
    for session in get_sessions(base_url):
        if session["session_id"] == session_id:
            motion, location, other = (
                session[f"{kind}_count"] for kind in ("motion", "location", "other")
            )
            print(
                f"The session now holds {motion + location + other} readings "
                f"({motion} motion, {location} location, {other} other)"
            )


def main():
    parser = argparse.ArgumentParser(
        description="Import a Sensor Logger JSON export through POST /api/ingest."
    )
    parser.add_argument("file", type=Path, help="the .json file exported from Sensor Logger")
    parser.add_argument(
        "--url", default="http://127.0.0.1:8081", help="where the API is (default: %(default)s)"
    )
    parser.add_argument("--session-id", help="add to this session instead of the recording's own")
    parser.add_argument(
        "--force", action="store_true", help="import even if another session covers the same time"
    )
    try:
        run(parser.parse_args())
    except ImportFailed as e:
        sys.exit(f"\nerror: {e}")
    except KeyboardInterrupt:
        sys.exit("\ninterrupted; run the same command again to continue")


if __name__ == "__main__":
    main()

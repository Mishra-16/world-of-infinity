"""Validate and normalize chat attachments before private storage.

Photo uploads are decoded and re-encoded with Pillow. Audio/video uploads
are inspected locally by FFprobe (part of FFmpeg); no transcoding is done.
"""
import json
import math
import shutil
import subprocess
import tempfile
import warnings
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path
from uuid import uuid4

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from PIL import Image, ImageOps


MB = 1024 * 1024
MAX_BYTES = {"image": 10 * MB, "audio": 10 * MB, "video": 25 * MB}
MAX_AUDIO_SECONDS = 300
MAX_IMAGE_PIXELS = 24_000_000
MAX_IMAGE_SIDE = 6000


@dataclass(frozen=True)
class ValidatedAttachment:
    file: ContentFile
    kind: str
    mime: str
    size: int


def read_upload(uploaded, kind):
    if kind not in MAX_BYTES:
        raise ValidationError("Choose image, audio or video.")

    if uploaded is None:
        raise ValidationError("Select an attachment.")

    limit = MAX_BYTES[kind]
    if not isinstance(uploaded.size, int) or not 0 < uploaded.size <= limit:
        raise ValidationError(
            f"Choose a non-empty {kind} file no larger than {limit // MB} MB."
        )

    data = BytesIO()
    try:
        uploaded.seek(0)
        for chunk in uploaded.chunks():
            if data.tell() + len(chunk) > limit:
                raise ValidationError(f"Attachment exceeds {limit // MB} MB.")
            data.write(chunk)
    except (OSError, ValueError):
        raise ValidationError("Could not read the attachment.") from None
    finally:
        uploaded.seek(0)

    if not data.tell():
        raise ValidationError("Attachment is empty.")

    return data.getvalue()


def normalized_attachment(data, kind, mime, extension):
    if not data or len(data) > MAX_BYTES[kind]:
        raise ValidationError(
            f"Processed {kind} file exceeds {MAX_BYTES[kind] // MB} MB."
        )
    return ValidatedAttachment(
        file=ContentFile(data, name=f"{uuid4().hex}.{extension}"),
        kind=kind,
        mime=mime,
        size=len(data),
    )


def validate_image(data):
    formats = {
        "JPEG": ("image/jpeg", "jpg"),
        "PNG": ("image/png", "png"),
        "WEBP": ("image/webp", "webp"),
    }

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(data)) as image:
                fmt = image.format
                if fmt not in formats:
                    raise ValidationError("Only JPEG, PNG and WebP photos are supported.")

                if (
                    not 0 < image.width <= MAX_IMAGE_SIDE
                    or not 0 < image.height <= MAX_IMAGE_SIDE
                    or image.width * image.height > MAX_IMAGE_PIXELS
                ):
                    raise ValidationError("Image dimensions are too large.")

                if getattr(image, "is_animated", False):
                    raise ValidationError("Animated images are not supported.")

                image = ImageOps.exif_transpose(image)
                image.thumbnail((4096, 4096), Image.Resampling.LANCZOS)

                # Re-create pixel data to discard unneeded EXIF and other metadata.
                mode = "RGB" if fmt == "JPEG" else "RGBA"
                clean = Image.new(mode, image.size)
                clean.paste(image.convert(mode))
                output = BytesIO()

                options = {"quality": 90, "optimize": True} if fmt == "JPEG" else {}
                if fmt == "WEBP":
                    options = {"quality": 90}
                clean.save(output, format=fmt, **options)

    except (
        OSError,
        ValueError,
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
    ):
        raise ValidationError("Invalid or damaged image file.") from None

    mime, extension = formats[fmt]
    return normalized_attachment(output.getvalue(), "image", mime, extension)


def finite_number(value):
    try:
        value = float(value)
    except (TypeError, ValueError):
        return None
    return value if math.isfinite(value) else None


def run_probe(path, entries, *, audio_packets=False):
    executable = shutil.which(getattr(settings, "CHAT_FFPROBE_BINARY", "ffprobe"))
    if executable is None:
        raise ValidationError(
            "Audio/video validation is unavailable. FFprobe must be installed."
        )

    command = [
        executable, "-v", "error",
        # No network protocols or playlist demuxers are allowed.
        "-protocol_whitelist", "file",
        "-format_whitelist", "mov,matroska,webm,ogg",
        "-probesize", "5000000",
        "-analyzeduration", "10000000",
    ]
    if audio_packets:
        command += ["-select_streams", "a:0", "-show_packets"]

    command += ["-show_entries", entries, "-of", "json", str(path)]

    try:
        result = subprocess.run(
            command,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=20,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        raise ValidationError("Unable to inspect this media file.") from None

    if result.returncode != 0:
        raise ValidationError("Invalid or unsupported media file.")

    # Protect JSON parsing from excessively large probe output.
    if len(result.stdout) > 24 * MB:
        raise ValidationError("Media metadata is too large.")

    try:
        decoded = json.loads(result.stdout)
    except (ValueError, UnicodeError):
        raise ValidationError("Unable to read media metadata.") from None

    if not isinstance(decoded, dict):
        raise ValidationError("Invalid media metadata.")
    return decoded


def get_audio_duration(path, general_duration, stream_duration):
    # MediaRecorder WebM frequently has no duration in its container metadata.
    # Inspect the actual packet timestamps as well, so the same limit works
    # for Chrome, Firefox and Safari.
    packet_data = run_probe(
        path,
        "packet=pts_time,dts_time,duration_time",
        audio_packets=True,
    )
    packets = packet_data.get("packets", [])
    if not isinstance(packets, list) or not packets or len(packets) > 200_000:
        raise ValidationError("Unable to verify this voice recording.")

    first = None
    last = None
    for packet in packets:
        if not isinstance(packet, dict):
            continue
        timestamp = finite_number(packet.get("pts_time"))
        if timestamp is None:
            timestamp = finite_number(packet.get("dts_time"))
        if timestamp is None:
            continue
        duration = finite_number(packet.get("duration_time"))
        duration = max(0, duration) if duration is not None else 0
        end = timestamp + duration
        first = timestamp if first is None else min(first, timestamp)
        last = end if last is None else max(last, end)

    candidates = [
        length for length in (general_duration, stream_duration)
        if length is not None and length > 0
    ]
    if first is not None and last is not None and last > first:
        candidates.append(last - first)
    if not candidates:
        raise ValidationError("Unable to determine voice recording duration.")

    return max(candidates)


def is_mp4(data):
    return len(data) >= 12 and data[4:8] == b"ftyp" and data[8:12] != b"qt  "


def is_webm(data):
    return data.startswith(b"\x1a\x45\xdf\xa3") and b"webm" in data[:4096]


def validate_audio_video(data, kind):
    if kind == "video" and not is_mp4(data):
        raise ValidationError("Choose an MP4 video.")

    if not (is_mp4(data) or is_webm(data) or data.startswith(b"OggS")):
        raise ValidationError("Unsupported audio/video container.")

    with tempfile.TemporaryDirectory(prefix="woi-media-") as directory:
        path = Path(directory) / "upload.bin"
        path.write_bytes(data)

        metadata = run_probe(
            path,
            "format=format_name,duration:stream=codec_type,codec_name,duration,width,height",
        )

        container = metadata.get("format", {})
        streams = metadata.get("streams", [])
        if not isinstance(container, dict) or not isinstance(streams, list):
            raise ValidationError("Invalid media metadata.")
        if not streams or not all(isinstance(stream, dict) for stream in streams):
            raise ValidationError("Media contains no valid audio or video stream.")

        format_names = set(str(container.get("format_name", "")).split(","))
        audio = [stream for stream in streams if stream.get("codec_type") == "audio"]
        video = [stream for stream in streams if stream.get("codec_type") == "video"]

        if len(audio) + len(video) != len(streams):
            raise ValidationError("Unsupported additional media streams.")

        if kind == "audio":
            if len(audio) != 1 or video:
                raise ValidationError("A voice recording must contain only audio.")

            codec = audio[0].get("codec_name")

            if is_webm(data) and {"webm", "matroska"} & format_names and codec == "opus":
                mime, extension = "audio/webm", "webm"
            elif data.startswith(b"OggS") and "ogg" in format_names and codec == "opus":
                mime, extension = "audio/ogg", "ogg"
            elif is_mp4(data) and "mov" in format_names and codec == "aac":
                mime, extension = "audio/mp4", "m4a"
            else:
                raise ValidationError("Use a WebM/Opus, Ogg/Opus or MP4/AAC voice recording.")

            duration = get_audio_duration(
                path,
                finite_number(container.get("duration")),
                finite_number(audio[0].get("duration")),
            )

            if duration > MAX_AUDIO_SECONDS + 0.25:
                raise ValidationError("Voice recordings must be 5 minutes or shorter.")

        else:
            if "mov" not in format_names or len(video) != 1 or len(audio) > 1:
                raise ValidationError("Use a valid MP4 video with one video stream.")
            if video[0].get("codec_name") != "h264":
                raise ValidationError("Use an MP4 video encoded with H.264.")
            if audio and audio[0].get("codec_name") != "aac":
                raise ValidationError("MP4 video audio must use AAC.")

            width = finite_number(video[0].get("width"))
            height = finite_number(video[0].get("height"))
            if (
                not width or not height
                or width > 4096 or height > 4096
                or width * height > 4096 * 2160
            ):
                raise ValidationError("Video resolution is unsupported (maximum 4K).")

            duration = finite_number(container.get("duration"))
            if duration is None or duration <= 0:
                duration = finite_number(video[0].get("duration"))
            if duration is None or duration <= 0:
                raise ValidationError("Unable to determine video duration.")

            mime, extension = "video/mp4", "mp4"

    return normalized_attachment(data, kind, mime, extension)


def validate_attachment(uploaded, kind):
    """Return a checked file and server-determined metadata, or ValidationError."""
    data = read_upload(uploaded, kind)

    if kind == "image":
        return validate_image(data)

    return validate_audio_video(data, kind)

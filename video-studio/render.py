#!/usr/bin/env python3
"""
BurnNote Automated Short-Video Studio (1080x1920 Vertical 9:16 for TikTok / YouTube Shorts / Reels)
- Zero paid APIs, zero watermarks: uses Pillow + edge-tts + ffmpeg.
- Renders crisp Astryx Neutral Obsidian frames with TikTok/Shorts/Reels safe zones,
  native Ukrainian & English neural voiceover, kinetic captions, and ready-to-paste upload captions.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

try:
    import edge_tts  # type: ignore
except ImportError:
    edge_tts = None  # type: ignore

try:
    from gtts import gTTS  # type: ignore
except ImportError:
    gTTS = None  # type: ignore

WIDTH = 1080
HEIGHT = 1920
FPS = 30

# TikTok / YouTube Shorts / Instagram Reels safe zones:
# Keep right margin >= 130px (action buttons), bottom >= 360px (captions/title overlay), top >= 145px.
PAD_LEFT = 72
PAD_RIGHT = 132
CONTENT_WIDTH = WIDTH - PAD_LEFT - PAD_RIGHT

BG_COLOR = (20, 20, 20)
GRID_COLOR = (34, 34, 34)
CARD_BG = (31, 31, 31)
CARD_BORDER = (58, 58, 58)
CODE_BG = (15, 15, 15)
TEXT_PRIMARY = (255, 255, 255)
TEXT_SECONDARY = (182, 182, 182)
TEXT_TERTIARY = (128, 128, 128)
ACCENT_PILL_BG = (42, 42, 42)

STATUS_PALETTE = {
    "success": {"bg": (32, 68, 36), "border": (100, 175, 76), "text": (166, 235, 166)},
    "danger": {"bg": (78, 28, 28), "border": (255, 112, 93), "text": (255, 182, 174)},
    "info": {"bg": (28, 50, 82), "border": (109, 156, 254), "text": (176, 208, 255)},
    "neutral": {"bg": (44, 44, 44), "border": (96, 96, 96), "text": (220, 220, 220)},
}

STUDIO_DIR = Path(__file__).resolve().parent
SCRIPTS_FILE = STUDIO_DIR / "scripts.json"
OUTPUT_ROOT = STUDIO_DIR / "output"


def pick_font(candidates: list[str], size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for p in candidates:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size=size)
            except OSError:
                continue
    return ImageFont.load_default()


FONT_SANS_BOLD = lambda sz: pick_font(
    [r"C:\Windows\Fonts\segoeuib.ttf", r"C:\Windows\Fonts\arialbd.ttf"], sz
)
FONT_SANS_REG = lambda sz: pick_font(
    [r"C:\Windows\Fonts\segoeui.ttf", r"C:\Windows\Fonts\arial.ttf"], sz
)
FONT_MONO_BOLD = lambda sz: pick_font(
    [r"C:\Windows\Fonts\consolab.ttf", r"C:\Windows\Fonts\consola.ttf"], sz
)
FONT_MONO_REG = lambda sz: pick_font(
    [r"C:\Windows\Fonts\consola.ttf", r"C:\Windows\Fonts\segoeui.ttf"], sz
)


def wrap_text(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.ImageFont, max_width: int) -> list[str]:
    words = text.split()
    if not words:
        return []
    lines: list[str] = []
    current = words[0]
    for w in words[1:]:
        candidate = f"{current} {w}"
        bbox = draw.textbbox((0, 0), candidate, font=font)
        if (bbox[2] - bbox[0]) <= max_width:
            current = candidate
        else:
            lines.append(current)
            current = w
    lines.append(current)
    return lines


def draw_rounded_box(
    draw: ImageDraw.ImageDraw,
    xy: tuple[int, int, int, int],
    radius: int,
    fill: tuple[int, int, int],
    outline: tuple[int, int, int] | None = None,
    width: int = 2,
) -> None:
    draw.rounded_rectangle(xy, radius=radius, fill=fill, outline=outline, width=width)


def render_scene_frame(
    out_png: Path,
    scene: dict[str, Any],
    scene_idx: int,
    total_scenes: int,
    site_host: str,
) -> None:
    img = Image.new("RGB", (WIDTH, HEIGHT), BG_COLOR)
    draw = ImageDraw.Draw(img)

    # Subtle Astryx architectural grid lines
    step = 90
    for gx in range(0, WIDTH, step):
        draw.line([(gx, 0), (gx, HEIGHT)], fill=GRID_COLOR, width=1)
    for gy in range(0, HEIGHT, step):
        draw.line([(0, gy), (WIDTH, gy)], fill=GRID_COLOR, width=1)

    # Top segmented scene progress indicator (safe margin y=96)
    seg_gap = 12
    seg_total_w = CONTENT_WIDTH
    seg_w = (seg_total_w - seg_gap * (total_scenes - 1)) // max(1, total_scenes)
    for idx in range(total_scenes):
        sx = PAD_LEFT + idx * (seg_w + seg_gap)
        fill_col = (240, 240, 240) if idx <= scene_idx else (56, 56, 56)
        draw.rounded_rectangle((sx, 96, sx + seg_w, 104), radius=4, fill=fill_col)

    # Brand header bar (y=138)
    f_brand = FONT_SANS_BOLD(34)
    f_meta = FONT_MONO_REG(24)
    draw_rounded_box(draw, (PAD_LEFT, 138, PAD_LEFT + 44, 182), radius=10, fill=(241, 241, 241))
    draw.text((PAD_LEFT + 12, 141), "B", font=FONT_SANS_BOLD(30), fill=(17, 17, 17))
    draw.text((PAD_LEFT + 60, 142), "BurnNote", font=f_brand, fill=TEXT_PRIMARY)
    draw.text((PAD_LEFT + 235, 149), "AES-256-GCM · Zero-Knowledge", font=f_meta, fill=TEXT_TERTIARY)

    # Scene badge
    badge_text = str(scene.get("badge", f"0{scene_idx + 1}"))
    f_badge = FONT_MONO_BOLD(25)
    b_box = draw.textbbox((0, 0), badge_text, font=f_badge)
    bw = (b_box[2] - b_box[0]) + 32
    draw_rounded_box(draw, (PAD_LEFT, 224, PAD_LEFT + bw, 272), radius=10, fill=ACCENT_PILL_BG, outline=CARD_BORDER, width=1)
    draw.text((PAD_LEFT + 16, 235), badge_text, font=f_badge, fill=TEXT_SECONDARY)

    # Bold Headline (y=305)
    f_head = FONT_SANS_BOLD(58)
    head_lines = wrap_text(draw, str(scene.get("headline", "")), f_head, CONTENT_WIDTH)
    y = 305
    for line in head_lines[:4]:
        draw.text((PAD_LEFT, y), line, font=f_head, fill=TEXT_PRIMARY)
        y += 74

    # Terminal / Proof Card
    card_top = max(560, y + 34)
    code_lines: list[str] = [str(x) for x in scene.get("codeLines", [])]
    f_code = FONT_MONO_REG(28)
    wrapped_code: list[str] = []
    for raw_line in code_lines[:5]:
        wrapped_code.extend(wrap_text(draw, raw_line, f_code, CONTENT_WIDTH - 64))

    code_block_h = max(140, len(wrapped_code) * 44 + 44)
    card_h = 84 + code_block_h + 104
    card_bottom = min(1240, card_top + card_h)

    draw_rounded_box(
        draw,
        (PAD_LEFT, card_top, WIDTH - PAD_RIGHT, card_bottom),
        radius=20,
        fill=CARD_BG,
        outline=CARD_BORDER,
        width=2,
    )

    # Card header strip
    draw.text((PAD_LEFT + 28, card_top + 24), "LIVE CRYPTOGRAPHIC TRACE", font=FONT_MONO_BOLD(22), fill=TEXT_TERTIARY)
    draw.line(
        [(PAD_LEFT + 28, card_top + 62), (WIDTH - PAD_RIGHT - 28, card_top + 62)],
        fill=CARD_BORDER,
        width=1,
    )

    # Code surface
    code_top = card_top + 78
    code_bottom = card_bottom - 94
    draw_rounded_box(
        draw,
        (PAD_LEFT + 24, code_top, WIDTH - PAD_RIGHT - 24, code_bottom),
        radius=12,
        fill=CODE_BG,
        outline=(44, 44, 44),
        width=1,
    )
    cy = code_top + 22
    for cline in wrapped_code:
        if cy + 36 > code_bottom - 12:
            break
        col = TEXT_PRIMARY
        lower = cline.lower()
        if any(tok in lower for tok in ["warning", "error", "leaked", "tamper", "risk"]):
            col = (255, 130, 115)
        elif any(tok in lower for tok in ["0%", "0 bytes", "offline verified", "sql delete", "157 bits"]):
            col = (130, 215, 130)
        draw.text((PAD_LEFT + 44, cy), cline, font=f_code, fill=col)
        cy += 44

    # Status pill at bottom of card
    st_type = str(scene.get("statusType", "neutral"))
    st_style = STATUS_PALETTE.get(st_type, STATUS_PALETTE["neutral"])
    st_label = str(scene.get("statusLabel", ""))
    pill_y1 = card_bottom - 76
    pill_y2 = card_bottom - 20
    draw_rounded_box(
        draw,
        (PAD_LEFT + 24, pill_y1, WIDTH - PAD_RIGHT - 24, pill_y2),
        radius=12,
        fill=st_style["bg"],
        outline=st_style["border"],
        width=2,
    )
    draw.text((PAD_LEFT + 44, pill_y1 + 14), st_label, font=FONT_SANS_BOLD(26), fill=st_style["text"])

    # Kinetic Caption Box in lower safe zone (y=1290..1495, comfortably above bottom 360px overlay)
    caption = str(scene.get("caption", "")).strip()
    if caption:
        f_cap = FONT_SANS_BOLD(40)
        cap_lines = wrap_text(draw, caption, f_cap, CONTENT_WIDTH - 48)[:2]
        cap_h = len(cap_lines) * 52 + 36
        cap_y1 = 1310
        cap_y2 = cap_y1 + cap_h
        draw_rounded_box(
            draw,
            (PAD_LEFT, cap_y1, WIDTH - PAD_RIGHT, cap_y2),
            radius=16,
            fill=(10, 10, 10),
            outline=(72, 72, 72),
            width=2,
        )
        ky = cap_y1 + 18
        for cl in cap_lines:
            draw.text((PAD_LEFT + 24, ky), cl, font=f_cap, fill=TEXT_PRIMARY)
            ky += 52

    # Crisp URL bar above bottom safe margin (y=1530)
    url_text = site_host
    f_url = FONT_MONO_BOLD(26)
    draw_rounded_box(
        draw,
        (PAD_LEFT, 1525, WIDTH - PAD_RIGHT, 1582),
        radius=12,
        fill=(30, 30, 30),
        outline=CARD_BORDER,
        width=1,
    )
    draw.text((PAD_LEFT + 22, 1540), url_text, font=f_url, fill=(144, 202, 144))

    out_png.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_png, format="PNG")


async def synthesize_voiceover(text: str, voice: str, lang: str, out_mp3: Path) -> bool:
    clean = text.strip()
    if not clean:
        return False
    if edge_tts is not None:
        try:
            comm = edge_tts.Communicate(clean, voice=voice, rate="+8%")
            await comm.save(str(out_mp3))
            if out_mp3.exists() and out_mp3.stat().st_size > 500:
                return True
        except Exception:
            pass
    if gTTS is not None:
        try:
            raw_mp3 = out_mp3.with_name(f"{out_mp3.stem}_raw.mp3")
            gTTS(clean, lang="uk" if lang == "uk" else "en", slow=False).save(str(raw_mp3))
            if raw_mp3.exists() and raw_mp3.stat().st_size > 500:
                run_ffmpeg(
                    [
                        "-i",
                        str(raw_mp3),
                        "-filter:a",
                        "atempo=1.12",
                        "-c:a",
                        "libmp3lame",
                        "-q:a",
                        "3",
                        str(out_mp3),
                    ]
                )
                raw_mp3.unlink(missing_ok=True)
                return out_mp3.exists() and out_mp4_size_ok(out_mp3)
        except Exception as exc:
            print(f"[warn] gTTS failed ({exc}); trying Windows SAPI.", file=sys.stderr)
    return False


def out_mp4_size_ok(p: Path) -> bool:
    return p.exists() and p.stat().st_size > 500


def synthesize_windows_sapi_fallback(text: str, out_wav: Path) -> bool:
    if os.name != "nt" or not text.strip():
        return False
    ps_script = (
        "Add-Type -AssemblyName System.Speech; "
        "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
        "$s.Rate = 1; "
        f"$s.SetOutputToWaveFile('{str(out_wav).replace(chr(39), chr(39)*2)}'); "
        f"$s.Speak('{text.replace(chr(39), chr(39)*2)}'); "
        "$s.Dispose();"
    )
    res = subprocess.run(
        ["powershell", "-NoProfile", "-Command", ps_script],
        capture_output=True,
        text=True,
        check=False,
    )
    return res.returncode == 0 and out_wav.exists() and out_wav.stat().st_size > 1000


def probe_duration_seconds(media_path: Path) -> float:
    res = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(media_path),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    try:
        return max(0.5, float(res.stdout.strip()))
    except Exception:
        return 3.5


def run_ffmpeg(args: list[str]) -> None:
    proc = subprocess.run(
        ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", *args],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg failed: {proc.stderr.strip()}")


def write_upload_caption(out_dir: Path, script: dict[str, Any], site_url: str) -> None:
    meta = script.get("uploadMeta", {})
    target_path = str(script.get("targetPath", "/"))
    base_link = f"{site_url.rstrip('/')}{target_path}"
    sep = "&" if "?" in base_link else "?"

    def with_utm(src: str) -> str:
        if "#" in base_link:
            pre, frag = base_link.split("#", 1)
            j = "&" if "?" in pre else "?"
            return f"{pre}{j}utm_source={src}#{frag}"
        return f"{base_link}{sep}utm_source={src}"

    caption_text = "\n".join(
        [
            f"=== UPLOAD PACKAGE: {script['id']} ({script['lang'].upper()}) ===",
            "",
            f"TITLE:\n{meta.get('title', script['title'])}",
            "",
            f"DESCRIPTION:\n{meta.get('description', '')}",
            "",
            f"HASHTAGS:\n{meta.get('hashtags', '#cybersecurity #privacy #burnnote')}",
            "",
            f"PINNED COMMENT:\n{meta.get('pinnedComment', base_link)}",
            "",
            "TRACKED LINKS:",
            f"  YouTube Shorts : {with_utm('youtube')}",
            f"  TikTok         : {with_utm('tiktok')}",
            f"  Instagram Reels: {with_utm('instagram')}",
            "",
        ]
    )
    (out_dir / "caption.txt").write_text(caption_text, encoding="utf-8")


async def render_single_video(
    script: dict[str, Any],
    voices: dict[str, str],
    site_url: str,
    keep_frames: bool = False,
) -> Path:
    vid_id = str(script["id"])
    lang = str(script.get("lang", "en"))
    voice = voices.get(lang, voices.get("en", "en-US-AndrewNeural"))
    scenes: list[dict[str, Any]] = list(script.get("scenes", []))
    target_path = str(script.get("targetPath", "/")).split("#")[0]
    display_url = f"{site_url.replace('https://', '').rstrip('/')}{'' if target_path == '/' else target_path}"

    out_dir = OUTPUT_ROOT / vid_id
    tmp_dir = out_dir / "_tmp"
    if tmp_dir.exists():
        shutil.rmtree(tmp_dir, ignore_errors=True)
    tmp_dir.mkdir(parents=True, exist_ok=True)

    scene_clips: list[Path] = []
    for idx, scene in enumerate(scenes):
        png_path = tmp_dir / f"scene_{idx:02d}.png"
        audio_mp3 = tmp_dir / f"scene_{idx:02d}.mp3"
        audio_wav = tmp_dir / f"scene_{idx:02d}.wav"
        clip_mp4 = tmp_dir / f"scene_{idx:02d}.mp4"

        render_scene_frame(png_path, scene, idx, len(scenes), display_url)

        voice_text = str(scene.get("voiceover", scene.get("headline", "")))
        has_audio = await synthesize_voiceover(voice_text, voice, lang, audio_mp3)
        audio_input: Path | None = audio_mp3 if has_audio else None
        if audio_input is None and lang != "uk" and synthesize_windows_sapi_fallback(voice_text, audio_wav):
            audio_input = audio_wav

        if audio_input is not None:
            audio_dur = probe_duration_seconds(audio_input)
            scene_dur = max(2.2, round(audio_dur + 0.35, 2))
            # Subtle alive push-in motion via animated crop/scale + padded voiceover audio
            run_ffmpeg(
                [
                    "-loop",
                    "1",
                    "-t",
                    f"{scene_dur:.2f}",
                    "-i",
                    str(png_path),
                    "-i",
                    str(audio_input),
                    "-filter_complex",
                    (
                        f"[0:v]scale=1120:1991,crop=1080:1920:"
                        f"'20*(1-t/{scene_dur:.2f})':'35*(1-t/{scene_dur:.2f})',"
                        f"fps={FPS},format=yuv420p[v];"
                        f"[1:a]aresample=44100,apad=pad_dur=0.40[a]"
                    ),
                    "-map",
                    "[v]",
                    "-map",
                    "[a]",
                    "-t",
                    f"{scene_dur:.2f}",
                    "-c:v",
                    "libx264",
                    "-preset",
                    "fast",
                    "-crf",
                    "20",
                    "-c:a",
                    "aac",
                    "-b:a",
                    "128k",
                    "-ar",
                    "44100",
                    "-ac",
                    "2",
                    str(clip_mp4),
                ]
            )
        else:
            scene_dur = 3.5
            run_ffmpeg(
                [
                    "-loop",
                    "1",
                    "-t",
                    f"{scene_dur:.2f}",
                    "-i",
                    str(png_path),
                    "-f",
                    "lavfi",
                    "-t",
                    f"{scene_dur:.2f}",
                    "-i",
                    "anullsrc=channel_layout=stereo:sample_rate=44100",
                    "-vf",
                    f"fps={FPS},format=yuv420p",
                    "-c:v",
                    "libx264",
                    "-preset",
                    "fast",
                    "-crf",
                    "20",
                    "-c:a",
                    "aac",
                    "-b:a",
                    "128k",
                    "-shortest",
                    str(clip_mp4),
                ]
            )
        scene_clips.append(clip_mp4)

    concat_list = tmp_dir / "concat.txt"
    concat_list.write_text(
        "\n".join(f"file '{c.resolve().as_posix()}'" for c in scene_clips),
        encoding="utf-8",
    )
    final_mp4 = out_dir / f"{vid_id}.mp4"
    run_ffmpeg(
        [
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_list),
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "20",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-movflags",
            "+faststart",
            str(final_mp4),
        ]
    )

    write_upload_caption(out_dir, script, site_url)

    if not keep_frames:
        shutil.rmtree(tmp_dir, ignore_errors=True)

    return final_mp4


async def async_main() -> int:
    parser = argparse.ArgumentParser(description="BurnNote Automated Short-Video Studio")
    parser.add_argument("--list", action="store_true", help="List available video script IDs")
    parser.add_argument("--id", type=str, help="Render a specific script ID")
    parser.add_argument("--lang", choices=["uk", "en", "all"], help="Render all scripts for a language")
    parser.add_argument("--all", action="store_true", help="Render all 10 scripts")
    parser.add_argument("--keep-frames", action="store_true", help="Keep temporary scene PNGs for visual inspection")
    args = parser.parse_args()

    data = json.loads(SCRIPTS_FILE.read_text(encoding="utf-8"))
    scripts: list[dict[str, Any]] = data["scripts"]
    voices: dict[str, str] = data.get("voices", {})
    site_url: str = data.get("siteUrl", "https://burnnote-vault.vercel.app")

    if args.list or (not args.id and not args.lang and not args.all):
        print("Available BurnNote Video Scripts:")
        for s in scripts:
            print(f"  - {s['id']:<26} [{s['lang']}] {s['title']}")
        return 0

    selected: list[dict[str, Any]] = []
    if args.id:
        selected = [s for s in scripts if s["id"] == args.id]
        if not selected:
            print(f"Error: script id '{args.id}' not found.", file=sys.stderr)
            return 1
    elif args.all or args.lang == "all":
        selected = scripts
    elif args.lang:
        selected = [s for s in scripts if s["lang"] == args.lang]

    for item in selected:
        print(f"Rendering {item['id']} ({item['lang']})...")
        out_mp4 = await render_single_video(item, voices, site_url, keep_frames=args.keep_frames)
        dur = probe_duration_seconds(out_mp4)
        size_kb = round(out_mp4.stat().st_size / 1024, 1)
        print(f"  OK -> {out_mp4} ({dur:.1f}s, {size_kb} KB)")
        print(f"       Caption -> {out_mp4.parent / 'caption.txt'}")

    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(async_main()))

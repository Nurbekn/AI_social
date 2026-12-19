# Video Studio

Optional cloud transcription uses the Gemini Interactions API only after the owner confirms that the source audio may be sent to Google. The pilot is limited to five minutes, validates model-provided word timestamps and leaves local Whisper as the default. Optional Gemini TTS generates a cached MP3 in the private Studio inbox; the owner still confirms voice-use rights and saves the project revision before rendering. `ENABLE_GOOGLE_TRANSCRIBE` and `ENABLE_GOOGLE_TTS` default to false.

Video Studio uses the same authenticated Studio projects and Atlas workflow queue as carousels. Import authorized MP4 or MOV footage or MP3, WAV or M4A podcast audio by upload or by basename from the operator-managed Studio inbox. FFmpeg prepares a local vertical waveform video from audio sources up to one hour. A public URL can be recorded as provenance. Studio does not fetch remote video URLs. Source metadata records duration, dimensions, audio tracks and the owner's rights statement. Uploaded sources are streamed to disk. Replacing a source begins a new timeline and keeps the preceding source and subtitle tracks recoverable by revision.

## Repurposing and original shorts

- Import or edit timestamped source cues. Ask Video Editor to select candidate ranges from a transcript window. The app derives candidate timestamps and excerpts from the indexed source cues. Review the hook, context, editing advice and translation requirements before selecting a clip.
- Scan a long transcript to shortlist bounded, distinct windows across the recording for editorial review. Choose a cue offset to review a different window or translate the corresponding cues. The shortlist uses text diversity and temporal coverage. It does not guarantee exhaustive editorial ranking.
- Use a validated cold-open cue and suggested hook from a highlight, or arrange up to eight cuts manually, including a cold open from the same footage, permitted stills from the associated draft, and hard cuts or dips to black. Set framing, overlay text, captions, watermark and original, silent or supplied MP3 audio.
- Create an original short from a draft image. Copywriter and Video Editor can propose a script and timed on-screen storyboard. A silent draft remains possible without narration. Still changes can use image asset IDs from the associated draft.
- Review completed MP4s and thumbnails in version history. For repurposed clips, verify context, edits and final playback before external use. Attach a completed MP4 to its linked draft to run publication preflight.

## FFmpeg and FFprobe

Install both commands on the backend host. Use an FFmpeg build with libx264, AAC, libass and drawtext support. Install DejaVu Sans for predictable fonts. The engine invokes fixed argument arrays with the local file protocol, disallows external MOV references, and never executes user or model shell code.

Exports are H.264 with yuv420p, 30 fps, and AAC where audio is selected and available. Vertical 1080×1920, square 1080×1080 and horizontal 1920×1080 use crop or pad. FFprobe checks final duration, dimensions and audio presence, and FFmpeg extracts a PNG thumbnail. Final audio/video quality and nuanced caption readability remain owner review steps.

The worker shares Atlas leases, retry, emergency stop and cancellation. One Studio media job runs at a time across workers. Stage progress comes from FFmpeg and supported local transcription output. Edits and renders work against saved project revisions. The UI reports a missing dependency or disabled scheduler. Local export status does not establish platform publication compatibility.

Instagram starts at nine seconds for an original short. Telegram and LinkedIn start at 15 seconds. The owner can change duration, including longer repurposed excerpts. The three-minute Studio export cap is a local resource limit. LinkedIn transport is unavailable.

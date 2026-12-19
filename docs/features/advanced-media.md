# Advanced Media

## Transcripts and subtitles

Import SRT or WebVTT, enter cues manually, or use optional local whisper.cpp. Cue start and end times, source text and optional speaker labels are editable. The original transcript and target-language track use independent fields. Video Editor returns translations with unchanged source timings for owner review. The UI can target successive cue offsets and merge accepted translated cues into the editable track.

SRT/VTT export supports source and clip timelines through the Studio API. The desktop export uses the clip timeline. Burned captions are remapped across edited cuts and checked for overlap, length and reading rate. Choose standard or larger high-contrast captions. Original-short storyboard text has a separate timed on-screen track. Translation quality and speaker attribution require review.

For optional local transcription, install `whisper-cli` and set `STUDIO_WHISPER_MODEL` to the absolute path of a local ggml model compatible with the audio language. The worker extracts the first audio track as 16 kHz mono PCM, then runs fixed whisper.cpp arguments on CPU with two threads for a source up to one hour long. It caches successful captions by immutable source and model file identity. Local captions require owner review. Optionally set `STUDIO_WHISPER_CLI` to the absolute path of the local executable. Local transcription sends no audio to a provider. [whisper.cpp CLI reference](https://github.com/ggml-org/whisper.cpp/blob/master/examples/cli/README.md)

## Audio and dubbing

Original audio can be normalized, muted or replaced by an authorized MP3 in the Studio inbox. A saved voiceover is copied to a content-addressed local file and reused on later exports. The renderer rejects narration longer than the cut and pads shorter narration with silence. Speech timing and voice authorization remain owner decisions. Studio can prepare a narration script from an original-short storyboard.

The existing ElevenLabs service has a preliminary quota check and cache. Studio reports live narration as unavailable until funding, overage controls, voice authorization and a persistent monthly budget can be verified together. Optional Gemini transcription and TTS have separate project allowlists and opt-in flags. Gemini transcription requires permission to send the specific source audio.

## Graphics

See [Carousel Studio](creative-studio.md#carousel-studio) for stored layouts and media. The older infographic helper remains available internally. Carousel charts require owner-entered values and a source URL already attached to the draft. The app checks the link against draft evidence. Numeric accuracy and interpretation remain editorial review.

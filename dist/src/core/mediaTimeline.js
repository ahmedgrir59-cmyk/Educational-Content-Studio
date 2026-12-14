export function clipDurationMs(media, asset) {
    const sourceEnd = media.endAt ?? (asset?.durationMs != null ? asset.durationMs / 1000 : undefined);
    if (sourceEnd == null)
        return 5000;
    return Math.max(0, (sourceEnd - Math.max(0, media.startAt)) * 1000);
}
export function timelineMediaEndMs(media, asset) {
    return Math.max(0, media.timelineStartMs ?? 0) + clipDurationMs(media, asset);
}
export function normalizedEnvelopeGain(currentSourceSeconds, media, asset) {
    const start = Math.max(0, media.startAt);
    const end = media.endAt ?? (asset?.durationMs != null ? asset.durationMs / 1000 : Number.POSITIVE_INFINITY);
    if (currentSourceSeconds < start || currentSourceSeconds > end)
        return 0;
    const elapsedMs = (currentSourceSeconds - start) * 1000;
    const remainingMs = Number.isFinite(end) ? Math.max(0, (end - currentSourceSeconds) * 1000) : Number.POSITIVE_INFINITY;
    const inGain = media.fadeInMs > 0 ? Math.min(1, elapsedMs / media.fadeInMs) : 1;
    const outGain = media.fadeOutMs > 0 ? Math.min(1, remainingMs / media.fadeOutMs) : 1;
    return Math.max(0, Math.min(1, Math.min(inGain, outGain)));
}
export function validateMediaEnvelope(media, asset) {
    const duration = clipDurationMs(media, asset);
    const warnings = [];
    if (media.endAt != null && media.endAt <= media.startAt)
        warnings.push("Clip Out يجب أن يكون بعد Clip In.");
    if (media.fadeInMs + media.fadeOutMs > duration && duration > 0)
        warnings.push("مجموع Fade In وFade Out أطول من مدة الـClip.");
    return warnings;
}
export function waveformBars(asset, maxBars = 56) {
    const peaks = (asset.waveform ?? []).filter(Number.isFinite).map(value => Math.max(0, Math.min(1, value)));
    if (!peaks.length)
        return [];
    if (peaks.length <= maxBars)
        return peaks;
    const step = peaks.length / maxBars;
    return Array.from({ length: maxBars }, (_, index) => {
        const from = Math.floor(index * step), to = Math.max(from + 1, Math.floor((index + 1) * step));
        return Math.max(...peaks.slice(from, to));
    });
}
export function voiceOverAsTimedMedia(voice) {
    return { startAt: voice.startAt, endAt: voice.endAt, timelineStartMs: voice.timelineStartMs, fadeInMs: voice.fadeInMs, fadeOutMs: voice.fadeOutMs };
}

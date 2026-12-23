"""Measures rendered audio the way a listener would judge it.

    python -I tools/audio/analyse.py [--png DIR] [--json FILE] a.wav b.wav ...
    python -I tools/audio/analyse.py --fade 22-29 take_1.wav take_2.wav ...

The second form treats the files as takes of one crossfade and averages them. The music breathes, so like is compared
with like: the mean during the fade with the means on either side, and its loudest three seconds with theirs.

One row per file:
  LUFS / LRA / TP   integrated loudness, loudness range (EBU R128) and true peak
  small             loudness left on a phone or laptop speaker (nothing below 200 Hz), relative to LUFS
  crest             peak over RMS, dB
  centr             spectral centroid, Hz (energy weighted)
  >4k >5k           share of energy above 4 and 5 kHz, dB
  sharp             sharpness, acum (DIN 45692 weighting), at 55 dB SPL
  rough / r95       dissonance of the spectral peaks (Vassilakis), mean and 95th percentile
  beat              amplitude beating between 3 and 20 Hz, percent
  noise             spectral flatness between 200 Hz and 4 kHz, 0 tones, 1 noise
  ons/s             note onsets per second
  loop@s            strongest self-similarity between two far apart passages, and their distance
  L/R               stereo correlation, and what a mono speaker loses in LU
  clicks            bursts above 6 kHz that no soft sound makes
"""
import json
import site
import sys
from pathlib import Path

try:
    import numpy as np
except ModuleNotFoundError:  # isolated mode hides per-user packages
    sys.path.append(site.getusersitepackages())
    import numpy as np
from scipy import signal
from scipy.io import wavfile

EPS = 1e-12


def db(x, ref=1.0):
    return 10 * np.log10(np.maximum(x, EPS) / ref)


def load(path):
    rate, x = wavfile.read(path)
    if x.dtype.kind == "i":
        x = x / float(np.iinfo(x.dtype).max)
    x = np.asarray(x, dtype=np.float64)
    if x.ndim == 1:
        x = np.stack([x, x], 1)
    if rate == 48000:  # twice as fast, and nothing judged here lives above 12 kHz
        rate, x = 24000, signal.resample_poly(x, 1, 2, axis=0)
    return rate, x


# ---------- loudness, ITU-R BS.1770 and EBU R128 ----------


def k_weight(x, rate):
    """The two K-weighting biquads, derived for any sample rate."""
    f0, gain, q = 1681.974450955533, 3.999843853973347, 0.7071752369554196
    k = np.tan(np.pi * f0 / rate)
    vh = 10 ** (gain / 20)
    vb = vh**0.4996667741545416
    a0 = 1 + k / q + k * k
    b1 = [(vh + vb * k / q + k * k) / a0, 2 * (k * k - vh) / a0, (vh - vb * k / q + k * k) / a0]
    a1 = [1, 2 * (k * k - 1) / a0, (1 - k / q + k * k) / a0]
    f0, q = 38.13547087602444, 0.5003270373238773
    k = np.tan(np.pi * f0 / rate)
    a0 = 1 + k / q + k * k
    a2 = [1, 2 * (k * k - 1) / a0, (1 - k / q + k * k) / a0]
    return signal.lfilter([1, -2, 1], a2, signal.lfilter(b1, a1, x, axis=0), axis=0)


def block_power(y, rate, size, hop):
    n, h = int(size * rate), int(hop * rate)
    c = np.concatenate([[0], np.cumsum((y**2).sum(1))])
    i = np.arange(0, max(1, len(y) - n + 1), h)
    return (c[np.minimum(i + n, len(y))] - c[i]) / n


def lufs(p):
    return -0.691 + db(p)


def loudness(x, rate):
    y = k_weight(x, rate)
    p = block_power(y, rate, 0.4, 0.1)
    keep = p[lufs(p) > -70]
    if not len(keep):
        return -99.0, 0.0
    keep = keep[lufs(keep) > lufs(keep.mean()) - 10]
    whole = lufs(keep.mean())
    s = block_power(y, rate, 3.0, 0.1)
    s = s[lufs(s) > -70]
    if not len(s):
        return whole, 0.0
    s = lufs(s[lufs(s) > lufs(s.mean()) - 20])
    return whole, float(np.percentile(s, 95) - np.percentile(s, 10))


def short_term(x, rate, size=3.0, hop=0.25):
    return lufs(block_power(k_weight(x, rate), rate, size, hop))


def true_peak(x):
    return float(20 * np.log10(np.abs(signal.resample_poly(x, 4, 1, axis=0)).max() + EPS))


# ---------- spectrum ----------


def spectra(m, rate, size, hop):
    n, h = int(size * rate), int(hop * rate)
    w = np.hanning(n)
    frames = [np.fft.rfft(m[i : i + n] * w) for i in range(0, max(1, len(m) - n + 1), h) if i + n <= len(m)]
    return np.fft.rfftfreq(n, 1 / rate), (np.abs(np.array(frames)) * 2 / w.sum()) ** 2


def sharpness(f, power, level):
    """Zwicker loudness per critical band without masking slopes; enough to rank timbres."""
    z = 13 * np.arctan(0.00076 * f) + 3.5 * np.arctan((f / 7500) ** 2)
    quiet = 3.64 * (np.maximum(f, 20) / 1000) ** -0.8 - 6.5 * np.exp(-0.6 * (f / 1000 - 3.3) ** 2) + 1e-3 * (f / 1000) ** 4
    bands = np.arange(0.5, 24, 1)
    spl = np.array([db(power[(z >= b - 0.5) & (z < b + 0.5)].sum()) for b in bands]) + level
    thr = np.array([quiet[(z >= b - 0.5) & (z < b + 0.5)].min(initial=60) for b in bands])
    n = 0.08 * 10 ** (thr * 0.023) * (np.maximum(0.5 + 0.5 * 10 ** ((spl - thr) / 10), 1) ** 0.23 - 1)
    g = np.where(bands > 15.8, 0.15 * np.exp(0.42 * (bands - 15.8)) + 0.85, 1)
    return float(0.11 * (n * g * bands).sum() / max(n.sum(), EPS))


def roughness(f, power, floor=-50):
    """Vassilakis pairwise roughness of the spectral peaks, on a frame scaled to unit energy."""
    lo = f < 5000
    mag = np.sqrt(power[lo])
    if mag.max() < 1e-6:
        return 0.0
    peaks, _ = signal.find_peaks(mag, height=mag.max() * 10 ** (floor / 20), distance=2)
    if len(peaks) < 2:
        return 0.0
    order = peaks[np.argsort(mag[peaks])[::-1][:60]]
    fp, a = f[order], mag[order]
    a = a / np.sqrt((a**2).sum())
    i, j = np.triu_indices(len(a), 1)
    small, big = np.minimum(a[i], a[j]), np.maximum(a[i], a[j])
    gap, base = np.abs(fp[i] - fp[j]), np.minimum(fp[i], fp[j])
    s = 0.24 / (0.0207 * base + 18.96)
    z = np.exp(-3.5 * s * gap) - np.exp(-5.75 * s * gap)
    return float(((small * big) ** 0.1 * 0.5 * (2 * small / (small + big)) ** 3.11 * z * np.sqrt(small * big) * 10).sum())


# ---------- time structure ----------


def mel_bank(rate, n, bands=40, lo=60, hi=6000):
    mel = lambda v: 2595 * np.log10(1 + v / 700)
    edges = 700 * (10 ** (np.linspace(mel(lo), mel(hi), bands + 2) / 2595) - 1)
    f = np.fft.rfftfreq(n, 1 / rate)
    return np.maximum(0, np.minimum((f - edges[:-2, None]) / np.diff(edges)[:-1, None], (edges[2:, None] - f) / np.diff(edges)[1:, None]))


def onsets(m, rate):
    """Counts notes that stand out: a clear rise within 60 ms in some band that carries the sound."""
    n, hop = int(rate * 0.043), int(rate * 0.01)
    _, _, s = signal.stft(m, rate, nperseg=n, noverlap=n - hop, nfft=n * 2, boundary=None)
    mel = mel_bank(rate, n * 2, 28) @ (np.abs(s) ** 2)
    smooth = signal.lfilter(np.ones(4) / 4, 1, mel, axis=1)
    ref = np.percentile(smooth.sum(0), 90)
    level = db(smooth / ref + 1e-4)
    # widen the past in frequency so vibrato and drift do not count as new notes
    past = np.maximum(np.maximum(level, np.roll(level, 1, 0)), np.roll(level, -1, 0))
    rise = np.maximum(0, level[:, 8:] - past[:, :-8])
    flux = np.sort(rise, 0)[-4:].mean(0)
    peaks, _ = signal.find_peaks(flux, height=4.5, prominence=3, distance=9)
    return len(peaks) / (len(m) / rate)


def beating(m, rate):
    """Share of the envelope that wobbles between 3 and 20 Hz, averaged over loudness-weighted bands."""
    total, weight = 0.0, 0.0
    for lo in (100, 200, 400, 800, 1600):
        band = signal.sosfilt(signal.butter(3, [lo, min(lo * 2, rate * 0.49)], "band", fs=rate, output="sos"), m)
        env = np.abs(signal.hilbert(band))
        step = max(1, int(rate / 200))
        env = signal.decimate(env, step, ftype="fir") if step > 1 else env
        rate_e = rate / step
        slow = signal.sosfiltfilt(signal.butter(2, 3, "low", fs=rate_e, output="sos"), env)
        mod = signal.sosfiltfilt(signal.butter(2, [3, 20], "band", fs=rate_e, output="sos"), env)
        e = float((band**2).mean())
        loud = slow > np.percentile(slow, 30)
        total += e * float(np.sqrt((mod[loud] ** 2).mean()) / max(slow[loud].mean(), EPS))
        weight += e
    return 100 * total / max(weight, EPS)


def repetition(m, rate, span=10.0, nearest=8.0):
    """Highest correlation between any two `span` second passages at least `nearest` seconds apart."""
    n, step = int(rate * 0.25), 0.25
    if len(m) < rate * (span * 2 + nearest):
        return 0.0, 0.0
    f, _, s = signal.stft(m, rate, nperseg=n, noverlap=0, boundary=None)
    use = (f > 60) & (f < 3000)
    pitch = np.round(12 * np.log2(f[use] / 440)).astype(int)
    pitch -= pitch.min()
    p = np.abs(s[use]) ** 2
    notes = np.array([p[pitch == k].sum(0) for k in range(pitch.max() + 1) if (pitch == k).any()])
    v = np.log10(notes / np.percentile(notes.sum(0), 90) + 1e-4)
    v -= v.mean(1, keepdims=True)
    if v.std() < 0.05:  # a held chord has nothing to repeat
        return 0.0, 0.0
    w = int(span / step)
    best, at = 0.0, 0.0
    e = np.concatenate([[0], np.cumsum((v**2).sum(0))])
    for lag in range(int(nearest / step), v.shape[1] - w):
        c = np.concatenate([[0], np.cumsum((v[:, lag:] * v[:, : v.shape[1] - lag]).sum(0))])
        k = len(c) - w
        num = c[w:] - c[:k]
        den = np.sqrt((e[w : w + k] - e[:k]) * (e[lag + w : lag + w + k] - e[lag : lag + k])) + EPS
        r = float((num / den).max())
        if r > best:
            best, at = r, lag * step
    return best, at


def clicks(x, rate):
    """Short bursts above 6 kHz that stick out of their surroundings and could be heard."""
    if rate < 16000:
        return []
    top = signal.sosfilt(signal.butter(6, 6000, "high", fs=rate, output="sos"), x, axis=0)
    n = int(rate * 0.002)
    e = db((top[: len(top) // n * n] ** 2).max(1).reshape(-1, n).max(1))
    around = signal.medfilt(e, 151)
    hit = np.flatnonzero((e > -64) & (e > around + 18))
    out = []
    for h in hit:
        if not out or h * 0.002 - out[-1][0] > 0.05:
            out.append((h * 0.002, float(e[h])))
    return out


# ---------- picture ----------


def picture(path, out):
    """Spectrogram with octaves of D marked, 80 dB deep, and the short-term loudness underneath."""
    from PIL import Image, ImageDraw

    rate, x = load(path)
    m = x.mean(1)
    width, height = 1500, 560
    n = int(rate * 0.17)
    hop = max(1, (len(m) - n) // width)
    f, _, s = signal.stft(m, rate, nperseg=n, noverlap=max(0, n - hop), nfft=n * 2, boundary=None)
    level = db(np.abs(s) ** 2)
    top = level.max()
    lo, hi = 36.7, rate / 2
    want = lo * (hi / lo) ** (np.arange(height)[::-1] / height)
    rows = np.clip(np.searchsorted(f, want), 0, len(f) - 1)
    img = np.clip((level[rows] - top + 80) / 80, 0, 1)
    stops = np.array([[8, 8, 24], [70, 20, 100], [190, 50, 90], [250, 150, 60], [255, 250, 210]], float)
    t = img * (len(stops) - 1)
    i = np.minimum(t.astype(int), len(stops) - 2)
    rgb = stops[i] + (stops[i + 1] - stops[i]) * (t - i)[..., None]
    sheet = Image.fromarray(rgb.astype(np.uint8)).resize((width, height))
    page = Image.new("RGB", (width + 60, height + 130), (16, 16, 24))
    page.paste(sheet, (60, 0))
    draw = ImageDraw.Draw(page)
    for k, name in enumerate(["D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "D9"]):
        y = height - height * np.log(36.708 * 2**k / lo) / np.log(hi / lo)
        if 0 <= y < height:
            draw.line([(60, y), (width + 60, y)], fill=(70, 70, 90))
            draw.text((4, y - 6), f"{name} {36.708 * 2**k:.0f}", fill=(200, 200, 210))
    seconds = len(m) / rate
    step = next(v for v in (1, 2, 5, 10, 20, 30, 60) if seconds / v <= 25)
    for k in range(0, int(seconds) + 1, step):
        px = 60 + width * k / seconds
        draw.line([(px, height), (px, height + 5)], fill=(200, 200, 210))
        draw.text((px + 2, height + 4), str(k), fill=(200, 200, 210))
    st = short_term(x, rate, 0.4, 0.1)
    for guide in (-20, -30, -40, -50):
        y = height + 20 + (-15 - guide) * 2.6
        draw.line([(60, y), (width + 60, y)], fill=(50, 50, 66))
        draw.text((4, y - 6), f"{guide} LUFS", fill=(160, 160, 176))
    pts = [(60 + width * (k * 0.1 + 0.2) / seconds, min(height + 128, height + 20 + (-15 - v) * 2.6)) for k, v in enumerate(st)]
    if len(pts) > 1:
        draw.line(pts, fill=(250, 200, 120), width=2)
    draw.text((66, 4), Path(path).stem, fill=(255, 255, 255))
    page.save(Path(out) / f"{Path(path).stem}.png")


# ---------- report ----------


def measure(path):
    rate, x = load(path)
    m = x.mean(1)
    whole, span = loudness(x, rate)
    f, p = spectra(m, rate, 0.17, 0.085)
    energy = p.sum(1)
    mean = p.mean(0)
    mag = np.sqrt(p)
    frame_centroid = (mag * f).sum(1) / np.maximum(mag.sum(1), EPS)
    ff, pp = spectra(m, rate, 0.68, 0.5)
    loud = pp.sum(1) > np.percentile(pp.sum(1), 90) * 1e-3
    rough = np.array([roughness(ff, q) for q in pp[loud]]) if loud.any() else np.zeros(1)
    band = (f > 200) & (f < 4000)
    flat = np.exp(np.log(p[:, band] + 1e-16).mean(1)) / (p[:, band].mean(1) + 1e-16)
    small = signal.sosfilt(signal.butter(4, 200, "high", fs=rate, output="sos"), x, axis=0)
    rep, lag = repetition(m, rate)
    c = np.corrcoef(x[:, 0], x[:, 1])[0, 1] if x[:, 0].std() > 0 and x[:, 1].std() > 0 else 1.0
    mono = np.stack([m, m], 1)
    return {
        "file": Path(path).stem,
        "sec": len(x) / rate,
        "lufs": whole,
        "lra": span,
        "tp": true_peak(x),
        "small": loudness(small, rate)[0] - whole,
        "crest": float(20 * np.log10(np.abs(x).max() + EPS) - db((x**2).mean())),
        "centroid": float((frame_centroid * energy).sum() / max(energy.sum(), EPS)),
        "over4k": float(db(mean[f >= 4000].sum() / max(mean.sum(), EPS))),
        "over5k": float(db(mean[f >= 5000].sum() / max(mean.sum(), EPS))),
        "sharp": sharpness(f, mean, 55 - whole),
        "rough": float(rough.mean()),
        "rough95": float(np.percentile(rough, 95)),
        "beat": beating(m, rate),
        "noise": float(np.average(flat, weights=energy + EPS)),
        "onsets": onsets(m, rate),
        "repeat": rep,
        "lag": lag,
        "stereo": float(c),
        "mono": loudness(mono, rate)[0] - whole,
        "clicks": len(clicks(x, rate)),
    }


HEAD = "file                       sec   LUFS  LRA    TP small crest centr   >4k   >5k sharp rough  r95  beat noise ons/s loop@s     L/R  mono clicks"


def row(r):
    return (
        f"{r['file'][:24]:24}{r['sec']:6.0f}{r['lufs']:7.1f}{r['lra']:5.1f}{r['tp']:6.1f}{r['small']:6.1f}{r['crest']:6.1f}"
        f"{r['centroid']:6.0f}{r['over4k']:6.0f}{r['over5k']:6.0f}{r['sharp']:6.2f}{r['rough']:6.2f}{r['rough95']:5.2f}"
        f"{r['beat']:6.1f}{r['noise']:6.3f}{r['onsets']:6.2f} {r['repeat']:.2f}@{r['lag']:<5.0f}{r['stereo']:5.2f}{r['mono']:6.1f}{r['clicks']:5d}"
    )


def fade(paths, start, end):
    """Loudness and roughness during a crossfade and on either side of it, averaged over takes, each as (mean, peak)."""
    power, rough = [], []
    for path in paths:
        rate, x = load(path)
        power.append(block_power(k_weight(x, rate), rate, 3.0, 0.25))
        f, p = spectra(x.mean(1), rate, 0.68, 0.5)
        rough.append([roughness(f, q) for q in p])
    power, rough = np.mean(power, 0), np.mean(rough, 0)
    # every block is labelled by its middle; a side is long enough for one whole breath of the music
    times = np.arange(len(power)) * 0.25 + 1.5, np.arange(len(rough)) * 0.5 + 0.34
    spans = (start - 17, start - 2), (start, end + 2), (end + 5, end + 20)
    part = lambda v, t, span: v[(t >= span[0]) & (t <= span[1])]
    loud = [(lufs(q.mean()), lufs(q.max())) for q in (part(power, times[0], span) for span in spans)]
    return loud, [(q.mean(), q.max()) for q in (part(rough, times[1], span) for span in spans)]


def main():
    args = sys.argv[1:]
    if args[0] == "--fade":
        start, end = map(float, args[1].split("-"))
        before, during, after = zip(*fade(args[2:], start, end))
        louder = [during[0][k] - max(before[0][k], after[0][k]) for k in (0, 1)]
        print(
            f"{Path(args[2]).stem[:20]:20} {len(args) - 2} takes  LUFS mean (peak): before {before[0][0]:.1f} ({before[0][1]:.1f})"
            f"  during {during[0][0]:.1f} ({during[0][1]:.1f})  after {after[0][0]:.1f} ({after[0][1]:.1f})  hump {louder[0]:+.1f} ({louder[1]:+.1f}) LU"
            f"   roughness peaks {before[1][1]:.2f} {during[1][1]:.2f} {after[1][1]:.2f}"
        )
        return
    out = None
    if "--json" in args:
        i = args.index("--json")
        out = args[i + 1]
        del args[i : i + 2]
    png = None
    if "--png" in args:
        i = args.index("--png")
        png = args[i + 1]
        Path(png).mkdir(parents=True, exist_ok=True)
        del args[i : i + 2]
    print(HEAD)
    rows = []
    for path in args:
        if png:
            picture(path, png)
        rows.append(measure(path))
        print(row(rows[-1]), flush=True)
    if out:
        Path(out).write_text(json.dumps(rows, indent=1))


if __name__ == "__main__":
    main()

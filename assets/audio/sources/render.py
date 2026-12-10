"""Render the original Christmas Symphony assets with NumPy, SciPy and FFmpeg."""
import json
import re
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfilt

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / 'public/audio'
RATE = 32000
rng = np.random.default_rng(20261209)
report = {}


def time(length):
    return np.arange(round(length * RATE)) / RATE


def band(t, low, high):
    return sosfilt(butter(2, [low, high], fs=RATE, btype='bandpass', output='sos'),
                   rng.normal(size=t.size))


def envelope(t, attack, release):
    return np.minimum(1, t / attack) * np.minimum(1, (t[-1] - t) / release)


def note(midi, length, instrument):
    t = time(length)
    f = 440 * 2 ** ((midi - 69) / 12)
    phase = 2 * np.pi * f * t
    if instrument == 'strings':
        tone = sum(np.sin(phase * (1 + detune) + .23 * np.sin(2 * np.pi * 4.2 * t))
                   for detune in [-.003, 0, .003]) / 3
        tone += .19 * np.sin(2 * phase) + .07 * np.sin(3 * phase)
        return tone * envelope(t, .75, min(1.2, length * .48))
    if instrument == 'celesta':
        partials = [(1, 1, 1.55), (2.01, .26, .42), (3.99, .12, .19), (6.81, .045, .10)]
    elif instrument == 'wood':
        partials = [(1, 1, .50), (3.92, .25, .12), (9.2, .055, .06)]
    else:
        partials = [(1, 1, 1.7), (2, .42, .78), (3.004, .21, .45), (4.013, .10, .26), (6.025, .07, .12)]
    tone = np.zeros_like(t)
    for ratio, level, decay in partials:
        if ratio * f < RATE * .46:
            tone += level * np.sin(phase * ratio) * np.exp(-t / decay)
    if instrument == 'piano':
        tone += .13 * np.sin(phase * 1.003) * np.exp(-t / 1.3)
        tone += .075 * band(t, 450, 2300) * np.exp(-t / .024)
    return tone * envelope(t, .012, min(.37, length * .35))


def place(mix, mono, at, level, pan=0, loop=False):
    index = round(at * RATE)
    if not loop and index >= len(mix):
        return
    n = len(mono) if loop else min(len(mono), len(mix) - index)
    sound = mono[:n, None] * (level * np.sqrt([(1 - pan) / 2, (1 + pan) / 2]))
    first = min(n, len(mix) - index)
    mix[index:index + first] += sound[:first]
    if first < n:
        mix[:n - first] += sound[first:]


def room(mix, loop=False):
    dry = mix.copy()
    for ms, level in [(37, .13), (61, .085), (113, .07), (173, .046), (257, .023)]:
        shift = round(RATE * ms / 1000)
        wet = np.roll(dry[:, ::-1], shift, axis=0)
        if not loop:
            wet[:shift] = 0
        mix += level * wet


# D major, with B minor and modal colour from G major seventh and E minor ninth.
CHORDS = [
    [50, 57, 61, 66, 69, 73], [47, 54, 62, 66, 69, 74],
    [43, 50, 59, 66, 69, 71], [45, 52, 59, 64, 69, 73],
    [52, 59, 62, 67, 71, 74], [42, 49, 57, 62, 66, 69],
]
THEMES = [
    [66, 69, 71, 76, 73, 69], [74, 73, 69, 66, 64, 66],
    [67, 71, 74, 78, 76, 71], [69, 73, 76, 78, 76, 73],
    [71, 74, 78, 76, 74, 67], [66, 69, 74, 73, 69, 66],
]


def phrase(mix, start, end, progression, lead, intensity, loop=False):
    bar = (end - start) / len(progression)
    for i, harmony in enumerate(progression):
        at = start + bar * i
        chord = CHORDS[harmony]
        for j, midi in enumerate(chord[1:5]):
            place(mix, note(midi, bar + .55, 'strings'), at, intensity * .032,
                  (j - 1.5) * .3, loop)
        for j, (fraction, voice) in enumerate(zip([0, .18, .34, .54, .71], [0, 2, 3, 1, 4])):
            place(mix, note(chord[voice], 2.35, 'piano'), at + fraction * bar,
                  intensity * (.115 if j == 0 else .061), -.32 + j * .10, loop)
        count = 3 if lead == 'piano' else 5
        for j, fraction in enumerate([.09, .31, .62, .77, .87][:count]):
            midi = THEMES[harmony][j if i % 2 == 0 else (j + 3) % 6]
            place(mix, note(midi, 1.8 if count == 3 else 1.22, lead), at + fraction * bar,
                  intensity * (.117 - j * .007), .27 if j % 2 else -.12, loop)


def export(name, data, peak, duration, loop=False):
    OUT.mkdir(parents=True, exist_ok=True)
    signal = data * (peak / np.max(np.abs(data)))
    commands = ['ffmpeg']
    try:
        from imageio_ffmpeg import get_ffmpeg_exe
        commands = [get_ffmpeg_exe()]
    except ImportError:
        pass
    with tempfile.TemporaryDirectory() as directory:
        wav = Path(directory) / 'asset.wav'
        with wave.open(str(wav), 'wb') as f:
            f.setparams((1 if signal.ndim == 1 else 2, 2, RATE, 0, 'NONE', 'not compressed'))
            f.writeframes(np.round(signal * 32767).astype('<i2').tobytes())
        path = OUT / f'{name}.mp3'
        subprocess.run(commands + ['-loglevel', 'error', '-y', '-i', str(wav), '-codec:a',
                                   'libmp3lame', '-b:a', '128k' if signal.ndim == 2 else '56k', str(path)], check=True)
        decoded = np.frombuffer(subprocess.check_output(commands + ['-loglevel', 'error', '-i', str(path),
                                                                    '-f', 'f32le', '-']), dtype='<f4')
    channels = 1 if signal.ndim == 1 else 2
    count = len(decoded) // channels
    report[name] = dict(seconds=count / RATE, channels=channels, sampleRate=RATE,
                        encodedBytes=path.stat().st_size, peak=float(np.abs(decoded).max()),
                        rms=float(np.sqrt(np.mean(decoded ** 2))),
                        clipped=int(np.count_nonzero(np.abs(decoded) >= 1)),
                        seam=float(np.max(np.abs(decoded[:channels] - decoded[-channels:]))) if loop else None)
    if count != round(duration * RATE):
        raise ValueError(f'Decoded duration differs for {name}: {count / RATE}')


def main():
    timeline = (ROOT / 'src/cinematic/CinematicTimeline.ts').read_text(encoding='utf-8')
    chapters = [int(number) for number in re.findall(r'\{ time: (\d+), preview:', timeline)]
    duration = int(re.search(r'readonly duration = (\d+)', timeline)[1])
    score = np.zeros((RATE * duration, 2))
    arrangements = [
        ([0, 2], 'piano', .50), ([1, 2, 0, 3], 'celesta', .69),
        ([0, 5, 2, 3], 'celesta', .74), ([4, 2, 3], 'celesta', .86),
        ([1, 4, 2, 0, 5], 'wood', .59), ([4, 2, 3], 'celesta', .66),
        ([2, 0, 3, 0], 'piano', .81),
    ]
    for (start, end), arrangement in zip(zip(chapters, chapters[1:] + [duration]), arrangements, strict=True):
        phrase(score, start, end, *arrangement)
    room(score)
    score *= np.minimum(1, (duration - time(duration)) / 2.3)[:, None]
    export('score', score, .64, duration)

    explore = np.zeros((RATE * 144, 2))
    sections = [[0, 2, 1, 3], [0, 5, 4, 3], [1, 2, 5, 3], [4, 2, 0, 3],
                [0, 5, 1, 2], [4, 3, 2, 0], [1, 4, 2, 3], [0, 5, 2, 3]]
    for i, section in enumerate(sections):
        phrase(explore, i * 18, (i + 1) * 18, section, ['piano', 'celesta', 'wood'][i % 3], .65, True)
    room(explore, True)
    export('explore', explore, .57, 144, True)

    for name, length, limits in [('wind', 24, (80, 630)), ('forest', 31, (180, 2000)), ('hearth', 17, (110, 880))]:
        t = time(length)
        raw = band(time(length + 1), *limits)
        noise = raw[:len(t)].copy()
        fade = time(1)
        noise[:len(fade)] = raw[len(t):] * (1 - fade) + noise[:len(fade)] * fade
        noise *= .35 + .19 * np.sin(2 * np.pi * 3 * t / length) + .12 * np.cos(2 * np.pi * 5 * t / length)
        if name == 'hearth':
            for at in rng.uniform(.1, length - .2, 112):
                pulse = time(.095)
                index = round(at * RATE)
                noise[index:index + len(pulse)] += band(pulse, 230, 3200) * np.exp(-46 * pulse) * rng.uniform(.06, .44)
        if name == 'forest':
            for at in [5.2, 19.5, 19.83, 26.6]:
                call = time(.28)
                index = round(at * RATE)
                noise[index:index + len(call)] += .09 * np.sin(2 * np.pi * (1320 * call - 600 * call**2)) * envelope(call, .065, .12)
        export(name, noise, .54, length, True)

    for name, tones, length in [
        ('lights', [74, 81, 85], 2.35), ('ribbon', [69, 74, 78, 81, 86, 90], 2.75),
        ('star', [62, 66, 73, 78, 81, 86], 3.4), ('greeting', [62, 69, 73, 76, 78], 3.4),
        ('gift-open', [76, 81, 85], 2.15), ('gift-close', [], .38), ('ui', [74], .22),
    ]:
        effect = np.zeros((round(RATE * length), 2))
        for i, midi in enumerate(tones):
            place(effect, note(midi, min(length, 2.55), 'celesta'), .068 * i + (.24 if name == 'gift-open' else 0),
                  (.37 if i == 0 else .24) / (1 + .17 * i), .39 * np.sin(i))
        if name.startswith('gift'):
            t = time(.32)
            rustle = band(t, 410, 5100) * envelope(t, .017, .21) * (.7 + .3 * np.cos(130 * t))
            knock = np.sin(2 * np.pi * (143 * t - 190 * t*t)) * np.exp(-29 * t) * envelope(t, .006, .12)
            place(effect, .21 * rustle + .36 * knock, .006, 1)
        room(effect)
        effect *= np.minimum(1, (length - time(length)) / .095)[:, None]
        export(name, effect, .57, length)

    for name, length, pitch in [('coco', .78, 432), ('coco-soft', .65, 362), ('purr', 2.9, 63)]:
        t = time(length)
        phase = 2 * np.pi * (pitch * t + (0 if name == 'purr' else 59 * t**2 + 14 * np.sin(5 * t)))
        voicing = sum(np.sin(i * phase) * (.6 / i) for i in range(1, 8))
        breath = band(t, 100, 1400) * (.5 + .5 * np.sin(2 * np.pi * 23 * t))
        if name == 'purr':
            voicing *= .25 + .75 * np.sin(2 * np.pi * 12.2 * t)**2
        export(name, (.68 * voicing + .32 * breath) * envelope(t, .075, .32), .55, length)

    (ROOT / 'docs/validation/m9-audio.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()

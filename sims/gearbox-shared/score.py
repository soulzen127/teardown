"""Score for the manual gearbox film: a light bed (Em9 chords, 100 bpm) at one level the whole way, a low engine hum
whose pitch follows the simulated engine speed (a four-cylinder fires twice a turn: rpm / 30 Hz), a metallic clack each
time a synchro sleeve slides onto its dog teeth, a quiet click on every button the tour presses and a soft air when the
exploded view opens and closes.

    node sims/gearbox-shared/timeline.mjs          # writes gearbox-film/timeline.json and engine.json
    python run_sfx.py sims/gearbox-shared/score.py

Every time comes from the tour simulation (gearbox-shared/tour.js), never a typed number.
"""

import json
import os

from sfx.score_kit import airy, bed, chords, hz, rumble, thud
from sfx.synth import click

TIMELINE = "../gearbox-film/timeline.json"
ENGINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../gearbox-film/engine.json")
OUT = os.path.join(os.environ.get("TEARDOWN_OUT", "teardown-out"), "gearbox-score.wav")
TARGET_LUFS = -14.0
SEED = 23

CHORDS = chords("Em9:E2 B2 D3 F#3 G3/E1", "Cmaj7:C3 E3 G3 B3/C2", "Gmaj7:G2 D3 F#3 B3/G1", "D6sus:D3 G3 A3 B3/D2")
MOTIF = [(0.5, hz("B4")), (1.5, hz("D5")), (2.5, hz("F#5"))]


def score(mix, tl):
    dur = tl["duration"]
    left, right, low, drums = bed(dur, 100, CHORDS, MOTIF, motif_voice="epiano", kicks=(0, 2.5), snares=(), hats=8, swing=0.0, keys_vel=0.65, keys_lp=3400)
    mix.put_stereo(0, left, right, 0.12)
    mix.put(0, low, 0.11)
    mix.put(0, drums, 0.04)

    # the engine: pitch from the simulated rpm, interpolated between the 20 Hz samples
    with open(ENGINE, encoding="utf8") as f:
        eng = json.load(f)
    rate, rows = eng["rate"], eng["samples"]

    def f_at(t):
        x = t * rate
        k = min(len(rows) - 2, int(x))
        u = min(1.0, x - k)
        rpm = rows[k][0] * (1 - u) + rows[k + 1][0] * u
        return rpm / 30.0

    mix.put(0, rumble(dur, f_at), 0.018)

    # the synchro sleeve landing on the dog teeth: a short low knock plus a bright tick
    for t in tl["engage"]:
        mix.put(t, thud(140, 0.035, 0.25), 0.07)
        mix.put(t + 0.01, click(3200, 0.02), 0.05)

    for t in tl["clicks"]:
        mix.put(t, click(2400, 0.025), 0.05)

    # the exploded view opening and closing
    for t in tl["explode"]:
        mix.put(t + 0.05, airy(1.2, 600, 1500, 0.6), 0.02)

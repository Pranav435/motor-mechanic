# Motor Mechanic

A game about how DC motors work and how robots control them. You train on a simulated motor, then run a workshop: fix motors by ear, set conveyor speeds, and pick parts for pushers, robot arms and robot dog legs. The robot then runs, and you hear whether your build works.

Play it at https://motors.blindiephoenix.com.

It's built to be played with a screen reader. Everything the animated cabinet shows is also spoken or heard, and it plays fine with VoiceOver on a Mac or an iPhone.

## Where it comes from

The game follows *Practical DC Motor Science for Robotics People*, notes by Ganesh Sreedhar with Prof. Andy Ruina. I wanted to understand those notes without working through every derivation, so I made this with Claude Code: it teaches each idea, then makes you use it. Any mistakes in the game are mine, not theirs.

## How a job works

Each of the seven jobs has two parts.

1. Training: a few short steps, each with a motor you can run. You hear what it does and read why.
2. A shift: clients bring contracts with fresh numbers every time. You pick voltages and parts, the motor runs, and builds that work get paid. A cheaper build that still works pays more. Some contracts can't be done at all, and turning those down honestly pays too.

Enough coins in a shift earns stars, opens the next job and adds a page to the logbook. Read together, the logbook pages sum up the notes.

| Job | What you do |
| --- | --- |
| Why motors spin | Diagnose broken motors by ear, fit commutators and coils, ship them |
| Voltage sets speed | Set conveyor belts to an exact speed, sometimes working out the motor's speed constant from a clue |
| Current sets torque | Delivery robots, where the load eats voltage and some loads would cook the winding |
| Stall | Pushers that need enough push to break free without burning out their driver |
| Gears | Robot arms with torque, speed and weight limits |
| Control loops | Robot dog legs that cross sand and kick a rock: pick the battery, the controller, the current limit and the driver |
| The big shift | One contract of each kind |

## Playing with a screen reader

- Each new screen moves focus to its heading.
- Results go to a live region, so you hear what the motor did and why without moving.
- The motor's hum rises with speed. A hiss under it follows current, so a stalled motor goes quiet on top and loud underneath.
- In the torque sounds, a short note first marks zero twist. Higher means pushing forward, lower means pulling backwards, and a tick marks each half turn.
- The cabinet, Sprocket the robot and the particles are hidden from assistive technology. With Reduce Motion on, the scenes hold still and show each state as a picture.

## The physics

The motor is the model from the notes, simulated in real time in 0.5 ms steps:

```
V = I·R + K·ω             K·ω is the back EMF
J·dω/dt = K·I − load − c·ω
```

`K` is both the torque constant and the speed constant, since they're the same number in SI units. Winding inductance is left out because current settles in about a millisecond at these values. The game's usual motor does 500 rpm per volt with a 2 ohm winding.

There are three brains: a fixed voltage, a PI speed loop that sets the voltage, and a PI speed loop that asks an ideal inner current loop for current, capped at a limit. Both loops stop integrating while they're saturated, so they don't wind up. The contract scoring was checked against the simulation, so the cheapest build the game calls correct really does pass when it runs.

All sound is synthesised with the Web Audio API. There are no audio files.

## Run it locally

There's no build step. Serve the `site` folder with any static server, for example:

```
python3 -m http.server -d site 8000
```

then open http://localhost:8000. Opening `index.html` straight from disk won't work, because browsers don't load JavaScript modules from `file://`.

## Deploy

It runs as a static-assets Cloudflare Worker. `wrangler.jsonc` points at `site/` and the custom domain.

```
npx wrangler deploy
```

## Files

| File | What's in it |
| --- | --- |
| `site/index.html` | The page, and the cabinet drawing as inline SVG |
| `site/css/style.css` | All the styling |
| `site/js/main.js` | Screens, training, the job board, the logbook and saved progress |
| `site/js/jobs.js` | Every training step and contract |
| `site/js/shift.js` | Running a shift: contracts, coins and the form controls |
| `site/js/motor.js` | The motor model and the controllers |
| `site/js/audio.js` | Sound effects, the motor hum and the torque sounds |
| `site/js/stage.js` | Drawing the cabinet, the job scenes and Sprocket |
| `site/js/fx.js` | Coins, confetti, sparks and smoke |

Progress is saved in your browser's local storage and nowhere else.

## License

MIT. See [LICENSE](LICENSE).

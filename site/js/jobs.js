// The seven jobs: the training steps that teach each idea, and the
// contracts that make the player use it.
//
// Every contract gets fresh numbers, so answers can't be memorised or
// guessed. Each one has a `max`: what the cheapest correct play earns.

import { RPM, nf, whole, rpm10, coins, newtonMetres, pick, shuffle, announce, state } from "./util.js";
import { sfx, playCurve, motorCurve } from "./audio.js";
import { sim, spin, kFromRpmPerVolt, heatWatts } from "./motor.js";
import { burnFx, mood, setBench } from "./stage.js";
import { shift, numberField, choice, actions, pay, spend, note, close } from "./shift.js";

const PLEASED = [
  '"Perfect. You\'re hired again."',
  '"That\'s exactly what we asked for."',
  '"The whole team cheered."',
  '"Smooth as anything."',
  '"Ten out of ten. Same time next week?"',
];

// ---------- job 1: the repair bench ----------

const COMPLAINTS = [
  'A toy shop sent this one in: "It makes a noise, but the car won\'t really go."',
  'From a fan maker: "Something feels off with this one."',
  'From a school robot club: "Please check it before our competition."',
  'From a drone builder: "Can you look this over?"',
  'From a model railway: "It\'s been acting strange."',
  'From a hobby shop: "A customer returned it. No idea why."',
];

function benchStates() {
  setBench(shift.list.map((c, j) => c.outcome || (j === shift.i ? "now" : "todo")));
}

function repair([coils0, commutator0], n, brief) {
  let coils = coils0;
  let commutator = commutator0;
  const needed = (commutator ? 0 : 1) + (coils === 1 ? 1 : 0);
  const contract = {
    title: `Motor ${n}`,
    brief,
    max: 20 - 5 * needed,
    scene: "bench",
    onShow: benchStates,
    render(box) {
      actions(box, [
        ["Listen", () => playCurve(motorCurve(coils, commutator), !commutator), "b ghost"],
        [
          "Fit a commutator, 5 coins",
          async () => {
            spend(5);
            if (commutator) note("It already had a commutator. That part's wasted.");
            else {
              commutator = true;
              note("Commutator fitted. Listen again before you ship it.");
            }
          },
          "b ghost",
        ],
        [
          "Add two more coils, 5 coins",
          async () => {
            spend(5);
            if (coils === 3) note("It already had three coils. That part's wasted.");
            else {
              coils = 3;
              note("Two coils added. Listen again before you ship it.");
            }
          },
          "b ghost",
        ],
        [
          "Ship it",
          async () => {
            if (commutator && coils === 3) {
              const bonus = shift.streak >= 1 ? 5 : 0;
              shift.streak++;
              contract.outcome = "ok";
              benchStates();
              pay(20 + bonus);
              close(
                `Shipped, and it runs smooth. Plus 20 coins${bonus ? `, and a 5 coin bonus for ${shift.streak} in a row` : ""}.`,
                "win",
              );
            } else {
              shift.streak = 0;
              contract.outcome = "bad";
              benchStates();
              sfx.fail();
              close(
                `It came straight back: it still ${
                  commutator
                    ? "lurches, dropping to zero twice a turn. It needed more coils"
                    : "rocks, because its twist reverses. It needed a commutator"
                }. No pay, and your streak is gone.`,
                "fail",
              );
            }
          },
          "b go",
        ],
      ]);
    },
  };
  return contract;
}

// ---------- job 2: conveyor belts ----------

const PLANTS = ["bakery", "bottling plant", "parcel depot", "sushi bar", "print shop", "toy factory"];

function conveyor(impossible, plant) {
  let rpv;
  let goal;
  if (impossible) {
    rpv = pick([250, 300, 400]);
    goal = pick([4500, 5000, 6000].filter((x) => x / rpv > 12.5));
  } else {
    do {
      rpv = pick([250, 300, 400, 500, 600, 750]);
      goal = pick([1500, 1800, 2400, 3000, 3600, 4500, 5000, 6000]);
    } while (goal / rpv > 11.5 || goal / rpv < 2 || Math.round((goal / rpv) * 4) !== (goal / rpv) * 4);
  }
  const volts = goal / rpv;
  const K = kFromRpmPerVolt(rpv);
  const v0 = pick([3, 4, 5, 6]);
  const k0 = pick([2, 3, 4]);
  const clue = {
    label: `Its label says ${rpv} rpm per volt.`,
    notes: `Its old notes say: ${v0} volts gave ${whole(v0 * rpv)} rpm with nothing on the belt.`,
    drill: `It has no label, so you spin its shaft with a drill at ${whole(k0 * rpv)} rpm and measure ${k0} volts coming out of its wires.`,
    none: "No label, no notes. You'll have to test it.",
  }[pick(["label", "notes", "drill", "none"])];
  const working = `It needed ${nf(volts)} volts: ${whole(goal)} divided by ${rpv} rpm per volt.`;

  return {
    title: `The ${plant}`,
    max: 25,
    scene: "belt",
    brief: `The ${plant} needs its belt at ${whole(goal)} rpm, with nothing loaded. ${clue} Your supply goes up to 12 volts.`,
    render(box) {
      const get = numberField(box, "Voltage to set, up to 12");
      const read = () => {
        const x = get();
        if (x == null || x <= 0 || x > 12) {
          note("Type a voltage from 0 to 12 first.");
          return null;
        }
        return x;
      };
      actions(box, [
        [
          "Deliver it",
          async () => {
            const x = read();
            if (x == null) return;
            const m = await spin({ V: x, K, band: [goal * 0.97, goal * 1.03] });
            const r = rpm10(m.w);
            const off = Math.abs(r - goal) / goal;
            if (impossible) {
              sfx.fail();
              close(
                `Only ${whole(r)} rpm. Even 12 volts gives just ${whole(12 * rpv)} rpm on this motor, so the honest answer was to turn it down. No pay.`,
                "fail",
              );
            } else if (off <= 0.03) {
              pay(25);
              close(`Spot on: ${whole(r)} rpm. Plus 25 coins. ${pick(PLEASED)}`, "win");
            } else if (off <= 0.1) {
              pay(10);
              close(`${whole(r)} rpm, ${Math.round(off * 100)} percent off. Plus 10 coins. ${working}`, "even");
            } else {
              sfx.fail();
              close(`${whole(r)} rpm, ${Math.round(off * 100)} percent off. No pay. ${working}`, "fail");
            }
          },
          "b go",
        ],
        [
          "Paid test run, 5 coins",
          async () => {
            const x = read();
            if (x == null) return;
            spend(5);
            const m = await spin({ V: x, K });
            note(`Test run at ${nf(x)} volts, nothing loaded: ${whole(rpm10(m.w))} rpm. That cost 5 coins.`);
          },
          "b ghost",
        ],
        [
          "Turn it down: 12 volts can't do it",
          async () => {
            if (impossible) {
              pay(25);
              close(
                `Good call. It would need ${nf(volts)} volts, and you only have 12. Plus 25 coins for an honest answer.`,
                "win",
              );
            } else {
              sfx.fail();
              close(`It could be done: ${nf(volts)} volts would have given ${whole(goal)} rpm. No pay.`, "fail");
            }
          },
          "b ghost",
        ],
      ]);
    },
  };
}

// ---------- job 3: delivery robots ----------

const BOTS = [
  ["hospital robot", "medicine trays"],
  ["warehouse robot", "boxes of tiles"],
  ["café robot", "trays of coffee"],
  ["library robot", "stacks of books"],
  ["hotel robot", "luggage"],
];

function delivery(kind, [bot, cargo]) {
  let amps;
  let goal;
  if (kind === "heat") {
    amps = pick([2.5, 3]);
    goal = pick([1000, 1500, 2000]);
  } else if (kind === "volts") {
    do {
      amps = pick([1, 1.5, 2]);
      goal = pick([4500, 5000, 5500]);
    } while (goal / 500 + 2 * amps <= 12.4);
  } else {
    do {
      amps = pick([0.5, 1, 1.5, 2]);
      goal = pick([2000, 2500, 3000, 3500, 4000]);
    } while (goal / 500 + 2 * amps > 12);
  }
  const volts = goal / 500 + 2 * amps;
  const watts = amps * amps * 2;
  const clue = {
    direct: `The load needs ${nf(amps)} amps.`,
    drop: `On a 10 volt test it ran 5,000 rpm empty and ${whole(5000 - 1000 * amps)} rpm loaded.`,
    heat: `Loaded, its winding turns ${nf(watts)} watts into heat.`,
    none: "Nobody knows what the load needs. You'll have to test it.",
  }[pick(["direct", "drop", "heat", "none"])];
  const split = `${nf(goal / 500)} volts of back EMF plus ${nf(amps)} amps times 2 ohms, ${nf(2 * amps)}, for the winding`;

  return {
    title: `The ${bot}`,
    max: 25,
    scene: "rover",
    sceneOptions: { cargo: true },
    brief: `The ${bot} carries ${cargo} and has to hold ${whole(goal)} rpm loaded. ${clue} Motor: 500 rpm per volt, 2 ohm winding, and the winding cooks above 12 watts of heat. Supply up to 12 volts.`,
    render(box) {
      const get = numberField(box, "Voltage to set, up to 12");
      const read = () => {
        const x = get();
        if (x == null || x <= 0 || x > 12) {
          note("Type a voltage from 0 to 12 first.");
          return null;
        }
        return x;
      };
      const cook = async (x) => {
        await spin({ V: x, loadAmps: amps, duration: 1.4 });
        sfx.burn();
        burnFx();
      };
      actions(box, [
        [
          "Deliver it",
          async () => {
            const x = read();
            if (x == null) return;
            if (watts > 12) {
              await cook(x);
              close(
                `Smoke from the winding! Carrying ${nf(amps)} amps, it makes ${nf(watts)} watts of heat whatever the voltage, and it's rated for 12. Turning it down was the right call. No pay.`,
                "fail",
              );
              return;
            }
            const m = await spin({ V: x, loadAmps: amps, band: [goal * 0.97, goal * 1.03] });
            const r = rpm10(m.w);
            const off = Math.abs(r - goal) / goal;
            if (kind === "volts") {
              sfx.fail();
              close(
                `Only ${whole(r)} rpm. It needs ${nf(volts)} volts: ${split}. That's over 12, so it should have been turned down. No pay.`,
                "fail",
              );
            } else if (off <= 0.03) {
              pay(25);
              close(`Spot on: ${whole(r)} rpm loaded. Plus 25 coins. ${pick(PLEASED)}`, "win");
            } else if (off <= 0.1) {
              pay(10);
              close(
                `${whole(r)} rpm, ${Math.round(off * 100)} percent off. Plus 10 coins. It needed ${nf(volts)} volts: ${split}.`,
                "even",
              );
            } else {
              sfx.fail();
              close(
                `${whole(r)} rpm, ${Math.round(off * 100)} percent off. No pay. It needed ${nf(volts)} volts: ${split}.`,
                "fail",
              );
            }
          },
          "b go",
        ],
        [
          "Paid test run, 5 coins",
          async () => {
            const x = read();
            if (x == null) return;
            spend(5);
            if (watts > 12) {
              await cook(x);
              note(`Test at ${nf(x)} volts: the winding got dangerously hot, so you cut the power. That cost 5 coins.`);
              return;
            }
            const m = await spin({ V: x, loadAmps: amps });
            note(`Test run at ${nf(x)} volts, loaded: ${whole(rpm10(m.w))} rpm. That cost 5 coins.`);
          },
          "b ghost",
        ],
        [
          "Turn it down",
          async () => {
            if (kind !== "ok") {
              pay(25);
              close(
                kind === "heat"
                  ? `Good call. ${nf(amps)} amps through 2 ohms makes ${nf(watts)} watts of heat, and no voltage changes that. Plus 25 coins.`
                  : `Good call. It needs ${nf(volts)} volts: ${split}. Plus 25 coins.`,
                "win",
              );
            } else {
              sfx.fail();
              close(`It could be done at ${nf(volts)} volts: ${split}. No pay.`, "fail");
            }
          },
          "b ghost",
        ],
      ]);
    },
  };
}

// ---------- job 4: pushers ----------

const DRIVERS = [
  { amps: 3, cost: 4 },
  { amps: 5, cost: 8 },
  { amps: 8, cost: 15 },
];
const PUSHES = [
  ["warehouse robot", "a jammed crate"],
  ["farm robot", "a stuck gate"],
  ["rescue robot", "a door blocked by rubble"],
  ["factory robot", "a sticky drawer"],
  ["parking robot", "a frozen barrier"],
];

function pusher([bot, thing]) {
  const push = pick([1.5, 2, 3, 4]);
  const speed = pick([3000, 4000, 5000, 6000]);
  const minVolts = Math.max(2 * push, speed / 500);
  const best = DRIVERS.find((d) => d.amps >= minVolts / 2 - 1e-9);
  return {
    title: `The ${bot}`,
    max: 30 - best.cost,
    scene: "push",
    brief: `The ${bot} has to shove ${thing}. Until it moves, the motor is stalled, and it needs ${nf(push)} amps of push to break free. Then it has to run at ${whole(speed)} rpm or faster. Motor: 500 rpm per volt, 2 ohm winding. Supply up to 24 volts. Pay: 30 coins, minus the driver.`,
    render(box) {
      const get = numberField(box, "Supply voltage, up to 24");
      const driver = choice(
        box,
        "Driver",
        DRIVERS.map((d) => ({ ...d, label: `${d.amps} amp driver, ${d.cost} coins` })),
      );
      actions(box, [
        [
          "Send it out",
          async () => {
            const V = get();
            if (V == null || V <= 0 || V > 24) {
              note("Type a voltage from 0 to 24 first.");
              return;
            }
            const d = driver();
            const stall = V / 2;
            await spin({ V, locked: true, duration: 1.3, limit: d.amps });
            if (stall > d.amps + 1e-9) {
              sfx.burn();
              burnFx();
              close(
                `Pop! Stalled at ${nf(V)} volts it pulled ${nf(stall, 1)} amps, and the driver only takes ${d.amps}. No pay.`,
                "fail",
              );
              return;
            }
            if (stall < push - 1e-9) {
              sfx.thunk();
              close(
                `Thunk. Stalled at ${nf(V)} volts it only pushes with ${nf(stall, 1)} amps, and it needed ${nf(push)}. No pay.`,
                "fail",
              );
              return;
            }
            const m = await spin({ V, duration: 2, limit: d.amps, band: [speed, 6000] });
            const r = rpm10(m.w);
            if (r < speed * 0.99) {
              sfx.fail();
              close(
                `It broke free, but only reached ${whole(r)} rpm. ${whole(speed)} rpm takes ${nf(speed / 500)} volts. No pay.`,
                "fail",
              );
              return;
            }
            pay(30 - d.cost);
            close(
              `It broke free and ran at ${whole(r)} rpm. Plus ${coins(30 - d.cost)} after the driver.${d.cost > best.cost ? " A cheaper driver could have done it." : " Cheapest driver that works!"}`,
              "win",
            );
          },
          "b go",
        ],
      ]);
    },
  };
}

// ---------- job 5: robot arms ----------

const MOTORS = [
  { name: "Zip", top: 12000, stall: 0.1, grams: 60, cost: 8, J: 2e-5 },
  { name: "Mid", top: 6000, stall: 0.25, grams: 150, cost: 15, J: 5e-5 },
  { name: "Brute", top: 1500, stall: 2, grams: 600, cost: 40, J: 4e-4 },
];
const GEARBOXES = [
  { ratio: 1, grams: 0, cost: 0 },
  { ratio: 5, grams: 20, cost: 5 },
  { ratio: 10, grams: 30, cost: 8 },
  { ratio: 20, grams: 40, cost: 10 },
  { ratio: 50, grams: 60, cost: 14 },
  { ratio: 100, grams: 80, cost: 18 },
];
// [torque needed, top speed needed, weight limit, robot, joint]. Each has
// a cheapest answer, and one of them is a big motor with no gearbox.
const ARMS = [
  [2, 100, 300, "camera crane", "tilt"],
  [5, 200, 400, "kitchen robot", "wrist"],
  [1.5, 1200, 700, "turntable robot", "spin"],
  [10, 50, 300, "welding robot", "elbow"],
  [1, 1000, 250, "toy robot", "shoulder"],
  [3, 250, 200, "lab robot", "pipette arm"],
];

function arm([torque, speed, maxGrams, robot, joint]) {
  const works = (m, g) =>
    m.stall * g.ratio >= torque - 1e-9 && m.top / g.ratio >= speed - 1e-9 && m.grams + g.grams <= maxGrams;
  let best = Infinity;
  for (const m of MOTORS) for (const g of GEARBOXES) if (works(m, g)) best = Math.min(best, m.cost + g.cost);
  return {
    title: `The ${robot}`,
    max: 60 - best,
    scene: "arm",
    brief: `The ${robot} needs its ${joint} joint built. It has to hold at least ${newtonMetres(torque)}, reach at least ${whole(speed)} rpm, and the motor plus gearbox must weigh ${maxGrams} grams or less. Everything runs at 12 volts. Pay: 60 coins, minus your parts.`,
    render(box) {
      const motor = choice(
        box,
        "Motor",
        MOTORS.map((m) => ({
          ...m,
          label: `${m.name}: top speed ${whole(m.top)} rpm, holds ${newtonMetres(m.stall)} at stall, ${m.grams} grams, ${m.cost} coins`,
        })),
      );
      const gearbox = choice(
        box,
        "Gearbox",
        GEARBOXES.map((g) => ({
          ...g,
          label: g.ratio === 1 ? "No gearbox" : `${g.ratio} to 1 gearbox, ${g.grams} grams, ${g.cost} coins`,
        })),
      );
      actions(box, [
        [
          "Build it and test",
          async () => {
            const m = motor();
            const g = gearbox();
            const grams = m.grams + g.grams;
            const cost = m.cost + g.cost;
            const holds = m.stall * g.ratio;
            const top = m.top / g.ratio;
            const ratio = g.ratio === 1 ? "no gearbox" : `${g.ratio} to 1`;
            if (grams > maxGrams) {
              sfx.thunk();
              close(`The arm can't carry its own drive: ${grams} grams, and the limit is ${maxGrams}. No pay.`, "fail");
              return;
            }
            const K = 12 / (m.top / RPM);
            const R = 12 / (m.stall / K);
            if (holds < torque - 1e-9) {
              await spin({ V: 12, K, R, J: m.J, loadTorque: torque / g.ratio, duration: 2 });
              sfx.groan();
              close(
                `It strains and stalls. ${m.name} with ${ratio} holds only ${newtonMetres(holds)}, and the joint needs ${nf(torque)}. No pay.`,
                "fail",
              );
              return;
            }
            await spin({ V: 12, K, R, J: m.J, loadTorque: (0.5 * torque) / g.ratio, duration: 2.5 });
            if (top < speed - 1e-9) {
              sfx.fail();
              close(
                `It lifts, but crawls: top speed is ${whole(top)} rpm, and the joint needs ${whole(speed)}. No pay.`,
                "fail",
              );
              return;
            }
            pay(60 - cost);
            close(
              `It lifts and swings: ${newtonMetres(holds)}, up to ${whole(top)} rpm, ${grams} grams. Plus ${coins(60 - cost)}.${cost > best ? " A cheaper build would have worked too." : " The cheapest build that works!"}`,
              "win",
            );
          },
          "b go",
        ],
      ]);
    },
  };
}

// ---------- job 6: robot dog legs ----------

const BATTERIES = [
  { volts: 6, cost: 0 },
  { volts: 9, cost: 2 },
  { volts: 12, cost: 4 },
  { volts: 18, cost: 6 },
  { volts: 24, cost: 8 },
];
const BRAINS = [
  { mode: "open", name: "Fixed voltage: battery straight to the motor", cost: 0 },
  { mode: "speed", name: "Speed loop", cost: 10 },
  { mode: "cascade", name: "Speed loop over a current loop", cost: 18 },
];

// The pass rules below match what the simulation does: a speed loop holds
// within 5 percent if the battery covers 5.75 volts of back EMF plus the
// winding drop, and a current limit needs about 0.2 amps above the sand's drag.
function dog(sandAmps) {
  const roomy = (b) => b.volts >= 5.75 + 2 * sandAmps;
  let best = Infinity;
  for (const b of BATTERIES) {
    if (!roomy(b)) continue;
    for (const d of DRIVERS) {
      if (b.volts / 2 <= d.amps) best = Math.min(best, b.cost + 10 + d.cost);
      if (d.amps >= sandAmps + 0.2) best = Math.min(best, b.cost + 18 + d.cost);
    }
  }
  return {
    title: "The robot dog",
    max: 50 - best,
    scene: "dog",
    sceneOptions: { withTerrain: true },
    brief: `A robot dog's leg has to hold 3,000 rpm on flat ground and through sand, where the drag takes ${nf(sandAmps)} extra amps. Then it kicks a rock and gets stuck. Motor: 500 rpm per volt, 2 ohm winding. Within 5 percent counts as holding speed. Pay: 50 coins, minus your parts.`,
    render(box) {
      const battery = choice(
        box,
        "Battery",
        BATTERIES.map((b) => ({ ...b, label: `${b.volts} volt battery, ${coins(b.cost)}` })),
      );
      const brain = choice(
        box,
        "Brain",
        BRAINS.map((b) => ({ ...b, label: `${b.name}, ${coins(b.cost)}` })),
      );
      const limit = numberField(box, "Current limit in amps, used only by the current loop");
      const driver = choice(
        box,
        "Driver",
        DRIVERS.map((d) => ({ ...d, label: `${d.amps} amp driver, ${d.cost} coins` })),
      );
      actions(box, [
        [
          "Send it out",
          async () => {
            const b = battery();
            const br = brain();
            const d = driver();
            const L = limit();
            if (br.mode === "cascade" && (L == null || L <= 0)) {
              note("Set a current limit for the current loop first.");
              return;
            }
            const cost = b.cost + br.cost + d.cost;
            let flat = 0;
            let sand = 0;
            let samples = 0;
            let hot = 0;
            let fried = false;
            let rockAmps = 0;
            let inSand = false;
            note("Rolling on flat ground.");
            await spin({
              mode: br.mode,
              vmax: b.volts,
              vfixed: b.volts,
              ilim: br.mode === "cascade" ? L : 99,
              startRpm: 3000,
              duration: 6.2,
              limit: d.amps,
              band: [2850, 3150],
              step: (t, dt) => {
                const m = sim.m;
                if (t > 1.2 && t < 1.5) flat = m.w * RPM;
                if (t >= 1.5 && !inSand) {
                  inSand = true;
                  m.load = sandAmps * m.K;
                  note("Into the sand.");
                }
                if (t > 4 && t < 4.5) {
                  sand += m.w * RPM;
                  samples++;
                }
                if (t >= 4.5 && !m.locked) {
                  m.load = 0;
                  m.locked = true;
                  m.w = 0;
                  note("Rock!");
                }
                if (m.locked) {
                  rockAmps = Math.max(rockAmps, Math.abs(m.I));
                  if (Math.abs(m.I) > d.amps + 0.05) {
                    hot += dt;
                    if (hot > 0.25) {
                      fried = true;
                      sim.stop = true;
                    }
                  }
                }
              },
            });
            sand = samples ? Math.round(sand / samples / 10) * 10 : 0;
            if (Math.abs(flat - 3000) > 150) {
              sfx.fail();
              close(
                `On flat ground it ran at ${whole(Math.round(flat / 10) * 10)} rpm, not 3,000. A fixed ${b.volts} volts gives about ${whole(b.volts * 500)} rpm, and nothing corrects it. No pay.`,
                "fail",
              );
              return;
            }
            if (sand < 2850) {
              sfx.fail();
              const why =
                br.mode === "open"
                  ? "A fixed voltage never noticed."
                  : br.mode === "cascade" && L < sandAmps + 0.2
                    ? `A ${nf(L)} amp limit leaves almost nothing above the sand's ${nf(sandAmps)} amps to speed back up.`
                    : `Holding 3,000 rpm in sand takes 6 volts of back EMF plus ${nf(2 * sandAmps)} volts to push ${nf(sandAmps)} amps through the winding, ${nf(6 + 2 * sandAmps)} in all, and the ${b.volts} volt battery ran out of room.`;
              close(`In the sand it slowed to ${whole(sand)} rpm. ${why} No pay.`, "fail");
              return;
            }
            if (fried) {
              sfx.burn();
              burnFx();
              close(
                `It held ${whole(sand)} rpm in the sand, but at the rock it pulled ${nf(rockAmps, 1)} amps and fried the ${d.amps} amp driver. No pay.`,
                "fail",
              );
              return;
            }
            pay(50 - cost);
            close(
              `It held ${whole(sand)} rpm in the sand and survived the rock at ${nf(rockAmps, 1)} amps. Plus ${coins(50 - cost)}.${cost > best ? " A cheaper build would have worked." : " The cheapest build that works!"}`,
              "win",
            );
          },
          "b go",
        ],
      ]);
    },
  };
}

// ---------- training helper: be the speed loop ----------

async function drive(human) {
  if (human && state.throttle) state.throttle.focus();
  const events = [
    [0, 0, "Flat ground. Hold 3,000."],
    [6, 1.5, "Sand!"],
    [14, 0, "Flat again!"],
  ];
  let k = -1;
  let onPace = 0;
  let lastPing = 0;
  let said = "on";
  let candidate = "on";
  let since = 0;
  await spin({
    mode: human ? null : "speed",
    V: 6.07,
    startRpm: 3000,
    duration: 20,
    band: [2750, 3250],
    step: (t, dt) => {
      while (k + 1 < events.length && t >= events[k + 1][0]) {
        k++;
        sim.m.load = events[k][1] * sim.m.K;
        announce("#train-result", events[k][2]);
      }
      if (human && state.throttle) sim.m.V = +state.throttle.value;
      const rpm = sim.m.w * RPM;
      const now = rpm < 2750 ? "slow" : rpm > 3250 ? "fast" : "on";
      if (now === "on") {
        onPace += dt;
        if (t - lastPing > 0.5) {
          sfx.ping();
          lastPing = t;
        }
      }
      if (now !== candidate) {
        candidate = now;
        since = t;
      }
      if (candidate !== said && t - since > 0.7) {
        said = candidate;
        if (human) announce("#train-result", said === "slow" ? "Too slow" : said === "fast" ? "Too fast" : "On pace");
      }
    },
  });
  const pct = Math.round((onPace / 20) * 100);
  if (human) mood(pct > 70 ? "happy" : "sad");
  return human
    ? `You were on pace ${pct}% of the time. In the sand you had to raise the voltage to about 9 volts to push the extra current. That's the speed loop's whole job.`
    : `The speed loop was on pace ${pct}% of the time. It measures, compares and adjusts hundreds of times a second.`;
}

// ---------- the jobs ----------

export const JOBS = [
  {
    id: "spin",
    name: "Why motors spin",
    pages: "1 to 9",
    scene: "bench",
    intro:
      "Your repair bench. Five motors are waiting. Listen to each one, fit what it needs, then ship it. A smooth motor pays 20 coins, each part costs 5, and a motor shipped broken comes back and pays nothing. Ship good ones in a row for a streak bonus.",
    lesson:
      "Current through a wire in a magnet's field gets pushed sideways, hardest when the wire crosses the field and not at all when it runs along it. A loop on a shaft turns those pushes into a twist, but the twist reverses every half turn, so a bare loop rocks. A commutator flips the current every half turn so the twist keeps one direction; brushless motors flip it with electronics. Several coils spaced around the rotor fill each other's dead spots, so torque stays nearly flat.",
    steps: [
      {
        text: "Run current through a wire that sits in a magnet's field, and the wire gets shoved sideways. The shove is strongest when the wire cuts straight across the field, and there's no shove at all when the wire runs along it. More current, a longer wire or a stronger magnet all make the shove bigger.",
      },
      {
        text: "Bend the wire into a loop on a shaft. One side gets shoved up and the other down, so the loop twists. But as it turns, the twist fades, hits zero, then pulls backwards. To hear it, each sound plays two turns: first a short note that means no twist, then higher for twisting forward and lower for pulling backwards. A tick marks each half turn.",
        demos: [
          [
            "Hear the bare loop",
            async () => {
              await playCurve(motorCurve(1, false), true);
              return "Hear it dip below the first note? That's the twist pulling backwards. A bare loop just rocks.";
            },
          ],
        ],
      },
      {
        text: "The fix is a commutator: a split ring on the shaft with brushes rubbing on it. Every half turn, right when the twist would reverse, it flips the direction of the current, so the twist keeps pushing the same way. Brushless motors do the same flip with electronics instead of brushes.",
        demos: [
          [
            "Hear it with a commutator",
            async () => {
              await playCurve(motorCurve(1, true), false);
              return "It never goes below the zero note now. But it still falls to zero twice every turn, so the motor lurches.";
            },
          ],
        ],
      },
      {
        text: "Second fix: more coils, spaced around the rotor. When one coil is at its dead spot, the others are still pushing. Real motors have many coils, so their twist, the torque, is almost flat. Careful though: extra coils without a commutator still rock, just harder.",
        demos: [
          [
            "Hear three coils",
            async () => {
              await playCurve(motorCurve(3, true), false);
              return "It stays high all the way round. That's a motor you can build a robot with.";
            },
          ],
          [
            "Three coils, no commutator",
            async () => {
              await playCurve(motorCurve(3, false), true);
              return "Still rocking, and swinging even further. Coils fill the gaps, but only the commutator stops the reversing.";
            },
          ],
        ],
      },
    ],
    shift: () => {
      const said = shuffle(COMPLAINTS);
      const kinds = shuffle([
        [1, false],
        [3, false],
        [1, true],
        [3, true],
        pick([
          [1, false],
          [3, false],
          [1, true],
        ]),
      ]);
      return kinds.map((kind, i) => repair(kind, i + 1, said[i]));
    },
  },
  {
    id: "volt",
    name: "Voltage sets speed",
    pages: "11 to 16",
    scene: "belt",
    intro:
      "Three factories need their conveyor belts set to an exact speed, and you get one go at each. Within 3 percent pays 25 coins, within 10 percent pays 10. A paid test run costs 5. If a job can't be done, an honest turn-down pays 25.",
    lesson:
      "A spinning motor is also a generator. It makes a voltage against your supply, called back EMF, that grows with speed: back EMF equals Ke times speed. With no load it speeds up until back EMF almost matches your voltage, so free-running speed is about voltage divided by Ke. Double the voltage, double the speed. Spinning free it draws almost no current, because almost no voltage is left over to push any.",
    steps: [
      {
        text: "Here's a trick from the PDF. Spin a loose motor's shaft by hand and it turns easily. Twist its two wires together and spin it again, and it fights you, harder the faster you go. The coils moving past the magnets are making a voltage. A motor is also a generator: spin it and it puts out a voltage in proportion to its speed.",
      },
      {
        text: "The same thing happens when you power it. As it speeds up, it makes a voltage that pushes back against your supply. That's called back EMF, and it grows with speed. This motor makes 1 volt of back EMF for every 500 rpm. Give it 6 volts and listen to it speed up.",
        demos: [
          [
            "Power it at 6 volts",
            async () => {
              const m = await spin({ V: 6 });
              return `It settled at ${whole(rpm10(m.w))} rpm. Its back EMF is ${nf(m.K * m.w, 1)} volts, almost all of your 6, so it draws only ${nf(m.I, 2)} amps.`;
            },
          ],
        ],
      },
      {
        text: "Why did it stop speeding up? Only the gap between your voltage and the back EMF pushes current, and current is what makes torque. As back EMF climbs toward your voltage, the gap closes, the push fades, and the speed levels off. So the voltage you give sets the speed it settles at. Try two more.",
        demos: [
          [
            "Try 3 volts",
            async () => {
              const m = await spin({ V: 3 });
              return `3 volts: ${whole(rpm10(m.w))} rpm.`;
            },
          ],
          [
            "Try 12 volts",
            async () => {
              const m = await spin({ V: 12 });
              return `12 volts: ${whole(rpm10(m.w))} rpm. Twice the voltage of before, twice the speed.`;
            },
          ],
        ],
      },
      {
        text: "The rule: with no load, speed is voltage divided by the motor's speed constant, Ke. This one does 500 rpm for every volt, but every motor has its own number, and the number works both ways. As a motor, 500 rpm per volt in. As a generator, 1 volt out per 500 rpm.",
      },
    ],
    shift: () => {
      const plants = shuffle(PLANTS);
      return shuffle([false, false, Math.random() < 0.6]).map((impossible, i) => conveyor(impossible, plants[i]));
    },
  },
  {
    id: "load",
    name: "Current sets torque",
    pages: "13 to 15",
    scene: "rover",
    sceneOptions: { cargo: true },
    intro:
      "Three delivery robots, one go each. Within 3 percent pays 25 coins, a paid test run costs 5, and an honest turn-down pays 25.",
    lesson:
      "Torque comes from current: torque equals Kt times current, instantly. A load needs torque, so it needs current. To let more current in, the motor slows a little, which lowers back EMF. Your voltage splits into back EMF plus current times the winding's resistance, and the winding turns current squared times resistance into heat, whatever the voltage. In SI units Kt and Ke are the same number.",
    steps: [
      {
        text: "Torque comes from current. Double the current, double the torque, and it happens instantly. The ratio is the torque constant, Kt. So a load, which needs torque, really needs current.",
      },
      {
        text: "Where does the extra current come from? The motor slows down a bit. Less speed means less back EMF, which leaves a bigger gap to push current. Run it free at 9 volts, then put on a parcel that needs 1.5 amps, and listen to the hum drop.",
        demos: [
          [
            "Run at 9 volts, no load",
            async () => {
              const m = await spin({ V: 9 });
              return `${whole(rpm10(m.w))} rpm, drawing ${nf(m.I, 2)} amps.`;
            },
          ],
          [
            "Add the parcel",
            async () => {
              const m = await spin({ V: 9, loadAmps: 1.5, startRpm: 4500 });
              return `It slowed to ${whole(rpm10(m.w))} rpm and now draws ${nf(m.I, 2)} amps. Pushing 1.5 amps through the 2 ohm winding uses up 3 volts, so back EMF fell by 3 volts, and speed fell by 1,500 rpm.`;
            },
          ],
        ],
      },
      {
        text: "So your supply voltage splits into two parts: back EMF, and current times the winding's resistance. That second part makes heat, not motion. The heat in watts is current times current times resistance, so it depends on what the load needs, not on the voltage you pick.",
        demos: [
          [
            "Make the load need 3 amps",
            async () => {
              const m = await spin({ V: 9, loadAmps: 3, startRpm: 3000 });
              return `${whole(rpm10(m.w))} rpm. Now 6 of your 9 volts go into the winding, making ${whole(heatWatts(m))} watts of heat: 3 times 3 times 2.`;
            },
          ],
        ],
      },
      {
        text: "One neat fact from the PDF: the electrical power going into back EMF comes out exactly as mechanical power, torque times speed. Write that out and you find Kt and Ke are the same number in SI units.",
      },
    ],
    shift: () => {
      const bots = shuffle(BOTS);
      return shuffle(["ok", "ok", pick(["volts", "heat", "heat", "ok"])]).map((kind, i) => delivery(kind, bots[i]));
    },
  },
  {
    id: "stall",
    name: "Stall",
    pages: "15 to 17",
    scene: "push",
    intro:
      "Three pushing jobs, one go each. You pick the supply voltage and the driver chip. Pay is 30 coins minus the driver, so don't overspend.",
    lesson:
      "Stalled, a motor makes no back EMF, so current jumps to voltage divided by resistance. That's its most current and most torque, and all the power becomes heat, which is how drivers, batteries and windings get cooked. Stall (no speed, most torque) and no-load (top speed, no torque) are the two ends of a straight line, the torque-speed line. More voltage pushes the whole line outwards, so a faster motor also has a bigger stall current.",
    steps: [
      {
        text: "Now hold the shaft so it can't turn. That's a stall. No spin means no back EMF, so nothing holds the current back except the winding's resistance. Current is voltage divided by resistance. Listen for it: the hum stops and the hiss, which is current, gets loud.",
        demos: [
          [
            "Hold it at a wall, at 12 volts",
            async () => {
              const m = await spin({ V: 12, locked: true, duration: 1.6 });
              return `${nf(m.I, 1)} amps, the most it can draw: 12 volts divided by 2 ohms. That's ${whole(heatWatts(m))} watts, and all of it turns into heat.`;
            },
          ],
        ],
      },
      {
        text: "Stall is the most torque the motor can make at that voltage, and the most current it can draw. It happens whenever a robot pushes against something that won't move. The driver chip feeding the motor has a current rating, and if the stall current is above it, the driver burns out.",
      },
      {
        text: "Stall and free-running are the two extremes. Free: top speed, no torque, almost no current. Stall: no speed, most torque, most current. Everything in between sits on a straight line from one to the other, the torque-speed line. Hear the load rise steadily from nothing to a stall.",
        demos: [
          [
            "Hear the whole line",
            async () => {
              const m = await spin({
                V: 12,
                duration: 6.5,
                step: (t) => (sim.m.load = Math.min(6.3, (t / 6) * 6.3) * sim.m.K),
              });
              return `From about 6,000 rpm with no load down to a stall at ${nf(m.I, 1)} amps. As the load climbed, the speed fell steadily and the current rose.`;
            },
          ],
        ],
      },
      {
        text: "More voltage pushes the whole line outwards. Top speed, stall current and stall torque all grow in proportion to voltage. That's the catch: the voltage that makes a motor fast also makes its stall current big.",
      },
    ],
    shift: () => shuffle(PUSHES).slice(0, 3).map(pusher),
  },
  {
    id: "gear",
    name: "Gears",
    pages: "17 to 24",
    scene: "arm",
    intro: "Three robot arms, one go each. Pick a motor and a gearbox. Pay is 60 coins minus your parts.",
    lesson:
      "A gearbox with ratio G multiplies torque by G and divides speed by G. The load feels G squared times lighter to the motor, while the motor's own rotor feels G squared times heavier from the output. That's why most robot joints use a small, fast, light motor with gears. Big strong motors are heavy, but now and then one with no gearbox, direct drive, is the right call.",
    steps: [
      {
        text: "Bare motors are fast and weak. The motor you've been running spins about 6,000 rpm at 12 volts, but stalls at only about 0.11 newton-metres. That won't lift a robot arm.",
      },
      {
        text: "A gearbox fixes that. Its ratio says how many times the motor turns for one turn of the output. A 10 to 1 gearbox multiplies torque by 10 and divides speed by 10. Try a few on this motor.",
        demos: [
          [1, "No gearbox"],
          [10, "10 to 1"],
          [50, "50 to 1"],
        ].map(([g, label]) => [
          label,
          async () => {
            await spin({ V: 12, duration: 1.5, loadTorque: 0.05 / g });
            return `${label}: up to ${whole(6000 / g)} rpm at the output, and about ${newtonMetres(0.11 * g)} at stall.`;
          },
        ]),
      },
      {
        text: "Gears also change how heavy things feel. To the motor, the load's inertia feels lighter by the ratio squared: with 10 to 1, a hundred times lighter. Looking back the other way, the motor's own spinning rotor feels a hundred times heavier from the output.",
      },
      {
        text: "That's why robots usually pair a small, light, fast motor with a gearbox. Big strong motors are heavy, and a robot arm has to carry its own motors. But when a joint needs to be fast and only fairly strong, a big motor with no gearbox, called direct drive, can be the answer.",
      },
    ],
    shift: () => shuffle(ARMS).slice(0, 3).map(arm),
  },
  {
    id: "ctl",
    name: "Control loops",
    pages: "25 to 29",
    scene: "rover",
    sceneOptions: { withTerrain: true },
    intro: "Two robot dog legs, one go each. Pick a battery, a brain and a driver. Pay is 50 coins minus your parts.",
    lesson:
      "Wired straight to a battery, a motor picks its own speed from the load: that's open loop. A speed loop measures speed with an encoder and adjusts the voltage, but only up to what the battery has. A current loop measures current through a tiny shunt resistor and adjusts the PWM, so it controls torque directly and caps current. The limit must leave room above what the load needs. Real drives stack them as a cascade: position asks speed, speed asks current. The inner loops are fastest.",
    steps: [
      {
        text: "Wired straight to a battery, a motor picks its own speed. Add load and it slows, and nothing notices. That's called open loop. Listen to a rover wheel on a fixed voltage drive into sand.",
        demos: [
          [
            "Fixed voltage, into the sand",
            async () => {
              const m = await spin({
                V: 6.07,
                startRpm: 3000,
                duration: 4.5,
                band: [2750, 3250],
                step: (t) => (sim.m.load = (t > 1.5 ? 1.5 : 0) * sim.m.K),
              });
              return `It was doing 3,000 rpm, then the sand dragged it down to ${whole(rpm10(m.w))}, and it stayed there.`;
            },
          ],
        ],
      },
      {
        text: "A speed loop fixes that. An encoder measures the speed, the loop compares it with the target and nudges the voltage, hundreds of times a second. But it can only raise the voltage as far as the battery goes. Try being the speed loop yourself for 20 seconds: start, then use the arrow keys on the throttle. The hum drops when you slow, and a soft ping means you're on 3,000 rpm.",
        demos: [
          ["Be the speed loop", () => drive(true)],
          ["Watch a real speed loop", () => drive(false)],
        ],
        throttle: true,
      },
      {
        text: "A current loop goes deeper. It measures current through a tiny resistor called a shunt and adjusts the voltage by switching it on and off very fast, which is PWM. Since torque follows current, that's direct control of torque, and it can cap the current. Hear the difference when a leg kicks a rock and gets stuck.",
        demos: [
          [
            "Speed loop hits a rock",
            async () => {
              const m = await spin({
                mode: "speed",
                startRpm: 3000,
                duration: 2.5,
                limit: 4,
                step: (t) => {
                  if (t > 0.6) {
                    sim.m.locked = true;
                    sim.m.w = 0;
                  }
                },
              });
              sfx.burn();
              burnFx();
              return `The speed loop saw a huge error and maxed the voltage. ${nf(m.I, 1)} amps, the full stall current. A 4 amp driver would be gone.`;
            },
          ],
          [
            "Speed loop over a current loop hits a rock",
            async () => {
              const m = await spin({
                mode: "cascade",
                startRpm: 3000,
                duration: 2.5,
                limit: 4,
                step: (t) => {
                  if (t > 0.6) {
                    sim.m.locked = true;
                    sim.m.w = 0;
                  }
                },
              });
              return `The speed loop asked for more, but the current loop held it to ${nf(m.I, 1)} amps. The leg pushes on safely.`;
            },
          ],
        ],
      },
      {
        text: "Real drives stack loops in a cascade: position asks speed, speed asks current, and the current loop makes it happen. The inner loops run fastest, current in milliseconds. The current limit is a balance: high enough to give the torque the job needs with some to spare, low enough to protect the driver. And none of it works if the battery can't supply the voltage.",
      },
    ],
    shift: () => shuffle([dog(pick([1, 1.5])), dog(pick([2, 2.5]))]),
  },
  {
    id: "big",
    name: "The big shift",
    pages: "all",
    scene: "belt",
    intro: "The big shift: one contract of each kind you've learned, one go each.",
    lesson:
      "The two rules that run the whole PDF: current sets torque, instantly. Voltage sets the speed the motor settles at, because back EMF grows with speed. Stall, gearing and control loops all follow from those two.",
    steps: [],
    shift: () => [
      delivery(pick(["ok", "volts", "heat"]), pick(BOTS)),
      pusher(pick(PUSHES)),
      arm(pick(ARMS)),
      dog(pick([1, 1.5, 2, 2.5])),
    ],
  },
];

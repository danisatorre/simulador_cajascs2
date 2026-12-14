// Racha: un premio por cada día seguido que se entra. El séptimo da una caja, y vuelve a empezar
// el ciclo. Si se falla un día, la racha empieza de cero.
const { getDb } = require('./db');
const { UserError } = require('./errors');
const { dayKey, dayLeft } = require('./calendar');
const { boxes } = require('./catalog');

const BOX = 'crate-4003'; // Operation Bravo Case
const REWARDS = [100, 200, 400, 600, 1000, 1500, BOX]; // céntimos, o la caja

// user.streak: { count, day }, con el último día cobrado
function streakState({ streak }) {
  const alive = [dayKey(), dayKey(-1)].includes(streak?.day);
  const count = alive ? streak.count : 0;
  const claimed = streak?.day === dayKey();
  const { name, image } = boxes.get(BOX);
  return {
    count,
    claimed,
    today: (claimed ? count - 1 : count) % REWARDS.length, // qué premio del ciclo toca hoy
    rewards: REWARDS.map((r) => (r === BOX ? { box: { id: BOX, name, image } } : { amount: r / 100 })),
    nextIn: dayLeft(),
  };
}

async function claimStreak(userId) {
  const { users } = await getDb();
  const user = await users.findOne({ _id: userId });
  const { count, claimed, today, rewards } = streakState(user);
  if (claimed) throw new UserError('Ya has cobrado el premio de hoy. Vuelve mañana.');
  const reward = REWARDS[today];
  await users.updateOne({ _id: userId }, {
    $set: { streak: { count: count + 1, day: dayKey() } },
    $inc: reward === BOX ? { [`giftsExtra.${BOX}`]: 1 } : { balance: reward },
  });
  return { count: count + 1, reward: rewards[today] };
}

module.exports = { streakState, claimStreak };

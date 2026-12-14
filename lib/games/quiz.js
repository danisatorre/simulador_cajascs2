// Quiz: adivinar una skin por un trozo de su imagen, o su desgaste mirándola en 3D. Gratis.
// Cada acierto seguido da más, con un máximo al día porque la respuesta se puede buscar.
const express = require('express');
const crypto = require('crypto');
const { items, WEARS, pick, randomFloat } = require('../catalog');
const { encode } = require('../inspect');
const { getDb } = require('../db');
const { action } = require('../action');
const { UserError } = require('../errors');
const { euros } = require('../economy');
const { emit } = require('../events');
const { dayKey } = require('../calendar');

const STEP = 10; // céntimos por cada acierto de la racha
const MAX_REWARD = 100;
const DAILY_MAX = 2000;
const OPTIONS = 4;

const skins = [...items.values()].filter((it) => it.type === 'skin' && !it.souvenir && it.image && it.minFloat != null);
const weaponOf = (it) => it.name.split(' | ')[0];
// Arma → sus skins, sin repetir nombre (las Doppler tienen varias fases)
const byWeapon = new Map();
for (const it of skins) {
  const same = byWeapon.get(weaponOf(it)) || new Map();
  if (!same.has(it.name)) same.set(it.name, it);
  byWeapon.set(weaponOf(it), same);
}
const guessable = [...byWeapon.values()].filter((m) => m.size >= OPTIONS).flatMap((m) => [...m.values()]);
const fullRange = skins.filter((it) => it.minFloat === 0 && it.maxFloat >= 0.8);

const QUESTIONS = {
  image() {
    const item = pick(guessable);
    const options = [item.name];
    while (options.length < OPTIONS) {
      const name = pick([...byWeapon.get(weaponOf(item)).keys()]);
      if (!options.includes(name)) options.push(name);
    }
    // x e y: centro del trozo, en % de la imagen. Cerca del medio, que es donde siempre hay arma.
    options.sort(); // por orden alfabético: no delata cuál es la buena
    return { itemId: item.id, options, answer: options.indexOf(item.name), x: crypto.randomInt(38, 63), y: crypto.randomInt(36, 51) };
  },
  float() {
    const item = pick(fullRange);
    const answer = crypto.randomInt(0, WEARS.length);
    const { min, max } = WEARS[answer];
    return { itemId: item.id, options: WEARS.map((w) => w.name), answer, float: randomFloat(min, Math.min(max, item.maxFloat)), pattern: crypto.randomInt(1, 1001) };
  },
};
const rewardFor = (streak, earned) => Math.max(0, Math.min(streak * STEP, MAX_REWARD, DAILY_MAX - earned));

// user.quiz: { day, earned, image: { round, streak, best, question }, float: { … } }
function view(quiz, mode) {
  const { round, streak, best, question: { itemId, options, x, y, float, pattern } } = quiz[mode];
  const item = items.get(itemId);
  const earned = quiz.day === dayKey() ? quiz.earned : 0;
  return {
    mode, round, streak, best, options,
    ...(mode === 'image' ? { image: item.image, x, y } : { name: item.name, image: item.image, hex: encode({ ...item, stattrak: false, float, pattern }) }),
    next: euros(rewardFor(streak + 1, earned)), earned: euros(earned), dailyMax: euros(DAILY_MAX),
  };
}
function modeOf(body) {
  if (typeof body?.mode !== 'string' || !Object.hasOwn(QUESTIONS, body.mode)) throw new UserError('Elige un tipo de pregunta');
  return body.mode;
}

const router = express.Router();

// La pregunta se guarda en la cuenta: recargar la página no la cambia
router.post('/', action(async (req) => {
  const mode = modeOf(req.body);
  const quiz = { day: dayKey(), earned: 0, ...req.user.quiz };
  if (!quiz[mode] || !items.has(quiz[mode].question.itemId)) {
    quiz[mode] = { round: 1, streak: 0, best: 0, ...quiz[mode], question: QUESTIONS[mode]() };
    const { users } = await getDb();
    await users.updateOne({ _id: req.user._id }, { $set: { quiz } });
  }
  return { game: view(quiz, mode) };
}, { prices: false }));

// Body: { mode, round, answer }, con la posición de la opción elegida
router.post('/guess', action(async (req) => {
  const mode = modeOf(req.body);
  const { round, answer } = req.body;
  const { users } = await getDb();
  const { quiz } = await users.findOne({ _id: req.user._id });
  const game = quiz?.[mode];
  if (!game || game.round !== round) throw new UserError('Esa pregunta ya no vale. Recarga la página.');
  if (!Number.isInteger(answer) || !game.question.options[answer]) throw new UserError('Elige una respuesta');
  const { question } = game;
  const correct = answer === question.answer;
  const earned = quiz.day === dayKey() ? quiz.earned : 0;
  const streak = correct ? game.streak + 1 : 0;
  const reward = correct ? rewardFor(streak, earned) : 0;
  const next = {
    ...quiz,
    day: dayKey(),
    earned: earned + reward,
    [mode]: { round: round + 1, streak, best: Math.max(game.best, streak), question: QUESTIONS[mode]() },
  };
  await users.updateOne({ _id: req.user._id }, { $set: { quiz: next }, $inc: { balance: reward } });
  await emit(req.user, 'quiz', { streak });
  return { correct, answer: question.answer, float: question.float ?? null, reward: euros(reward), game: view(next, mode) };
}, { prices: false }));

module.exports = router;

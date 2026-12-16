// Racha, misiones, trabajos y granja: todo lo que se cobra sin apostar
const express = require('express');
const { action } = require('./action');
const { emit } = require('./events');
const { claimMission } = require('./missions');
const { claimStreak } = require('./streak');
const { startJob, collectJob, quitJob } = require('./jobs');
const { collectFarm, upgradeFarm, setFarmCoin } = require('./farm');

const noPrices = { prices: false };
const router = express.Router();

router.post('/streak', action(async (req) => {
  const result = await claimStreak(req.user._id);
  await emit(req.user, 'streak', { count: result.count });
  return result;
}, noPrices));
// Body: { id, weekly }
router.post('/mission', action((req) => claimMission(req.user, req.body || {}), noPrices));
// Body: { hours }
router.post('/job', action((req) => startJob(req.user._id, req.body?.hours), noPrices));
router.post('/job/collect', action(async (req) => {
  const result = await collectJob(req.user._id);
  await emit(req.user, 'job', { rank: result.rank });
  return result;
}, noPrices));
router.post('/job/quit', action((req) => quitJob(req.user._id), noPrices));
router.post('/farm/collect', action((req) => collectFarm(req.user._id), noPrices));
// Body: { coin }: id de la moneda, o null para minar euros
router.post('/farm/coin', action((req) => setFarmCoin(req.user._id, req.body?.coin ?? null), noPrices));
// Body: { level }, el que se quiere comprar
router.post('/farm/upgrade', action(async (req) => {
  await upgradeFarm(req.user._id, req.body?.level);
  await emit(req.user, 'farm', { level: req.body.level });
}, noPrices));

module.exports = router;

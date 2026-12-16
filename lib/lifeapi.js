// Rutas de Mi vida (lib/life.js): personaje, propiedades y criptomonedas
const express = require('express');
const { action } = require('./action');
const life = require('./life');

const noPrices = { prices: false };
const router = express.Router();

router.get('/market', (req, res) => res.json({ coins: life.market(), step: life.STEP }));
// Body: { look }
router.post('/look', action((req) => life.setLook(req.user._id, req.body?.look), noPrices));
// Body: { kind, id }; en use, id null quita el reloj
router.post('/buy', action((req) => life.buyProp(req.user._id, req.body?.kind, req.body?.id), noPrices));
router.post('/sell', action((req) => life.sellProp(req.user._id, req.body?.kind, req.body?.id), noPrices));
router.post('/use', action((req) => life.useProp(req.user._id, req.body?.kind, req.body?.id ?? null), noPrices));
// Body: { coin, amount } en euros y, para venderlo todo, { coin, all: true }
router.post('/coin/buy', action((req) => life.buyCoin(req.user._id, req.body?.coin, req.body?.amount), noPrices));
router.post('/coin/sell', action((req) => life.sellCoin(req.user._id, req.body?.coin, req.body || {}), noPrices));

module.exports = router;

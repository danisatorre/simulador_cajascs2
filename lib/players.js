// Perfiles públicos: nivel, tamaño del inventario y colección personal.
// Las skins de la colección ("saved") no se pueden vender ni apostar.
const express = require('express');
const { ObjectId } = require('mongodb');
const { getDb } = require('./db');
const { action } = require('./action');
const { UserError } = require('./errors');
const { refreshPrices, withPrice } = require('./prices');
const { pickItems, ensureRoom, sumCents, euros } = require('./economy');
const { levelOf } = require('./levels');
const { achievementsOf } = require('./achievements');
const { tagOf } = require('./clans');
const { publicLife } = require('./life');

const MAX_PLAYERS = 50;
// Las skins de una batalla que aún se está viendo delatarían quién gana
const visible = { hold: { $not: /^battle:/ } };

const players = express.Router();

// Jugadores con más skins
players.get('/', async (req, res, next) => {
  try {
    const { items } = await getDb();
    const rows = await items.aggregate([
      { $match: visible },
      { $group: { _id: '$userId', count: { $sum: 1 }, saved: { $sum: { $cond: ['$saved', 1, 0] } } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: MAX_PLAYERS },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
      { $unwind: '$user' },
      { $project: { _id: 0, id: '$_id', count: 1, saved: 1, username: '$user.username', avatar: '$user.avatar', xp: '$user.xp', prestige: '$user.prestige' } },
      { $sort: { count: -1, id: 1 } },
    ]).toArray();
    res.json(rows.map(({ xp, ...row }) => ({ ...row, level: levelOf(xp) })));
  } catch (err) { next(err); }
});

// Por identificador: los nombres se pueden repetir. Por nombre solo funcionan los
// enlaces antiguos, y llevan a la primera cuenta que lo tuvo.
players.get('/:id', async (req, res, next) => {
  try {
    const { users, items } = await getDb();
    const { id } = req.params;
    const user = /^[0-9a-f]{24}$/.test(id)
      ? await users.findOne({ _id: new ObjectId(id) })
      : await users.findOne({ usernameLower: id.toLowerCase() }, { sort: { _id: 1 } });
    if (!user) throw new UserError('Ese jugador no existe', 404);
    await refreshPrices();
    const all = await items.find({ userId: user._id, ...visible }).toArray();
    const saved = all.filter((it) => it.saved).sort((a, b) => b.savedAt - a.savedAt);
    res.json({
      id: String(user._id),
      username: user.username,
      avatar: user.avatar || null,
      level: levelOf(user.xp),
      prestige: user.prestige || 0,
      clan: await tagOf(user._id),
      achievements: achievementsOf(user),
      life: publicLife(user),
      inventory: { count: all.length, value: euros(sumCents(all)) },
      collection: saved.map(({ _id, userId, saved: _saved, savedAt, ...it }) => withPrice(it)),
    });
  } catch (err) { next(err); }
});

const collection = express.Router();

collection.post('/add', action(async (req) => {
  const chosen = await pickItems(req.user._id, req.body?.uids, { max: Infinity });
  const { items } = await getDb();
  await items.updateMany({ _id: { $in: chosen.map((it) => it._id) } }, { $set: { saved: true, savedAt: Date.now() } });
}, { prices: false }));

collection.post('/remove', action(async (req) => {
  const { uid } = req.body || {};
  if (typeof uid !== 'string') throw new UserError('Selección no válida');
  await ensureRoom(req.user._id, 1);
  const { items } = await getDb();
  const { matchedCount } = await items.updateOne({ userId: req.user._id, uid, saved: true }, { $unset: { saved: '', savedAt: '' } });
  if (!matchedCount) throw new UserError('Esa skin no está en tu colección');
}, { prices: false }));

module.exports = { players, collection };

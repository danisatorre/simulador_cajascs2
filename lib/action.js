const { requireUser } = require('./auth');
const { withLock, accountState } = require('./economy');
const { requirePrices } = require('./prices');

// Ruta que usa la cuenta: exige sesión, no se solapa con otras del mismo
// usuario y añade a la respuesta el estado actualizado de la cuenta.
function action(fn, { prices = true } = {}) {
  return [requireUser, async (req, res, next) => {
    try {
      if (prices) await requirePrices();
      const result = await withLock(`user:${req.user._id}`, () => fn(req));
      res.json({ ...result, account: await accountState(req.user._id) });
    } catch (err) { next(err); }
  }];
}
module.exports = { action };

// Error cuyo mensaje se puede enseñar al usuario
class UserError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'UserError';
    this.status = status;
  }
}
module.exports = { UserError };

// Statistics bucket by local calendar; pin the timezone so tests are deterministic.
module.exports = () => {
  process.env.TZ = 'UTC';
};

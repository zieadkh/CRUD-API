const isValidObjectId = (id) => /^[0-9a-fA-F]{24}$/.test(id);

const parseLimit = (value, fallback = 20) => {
  const n = parseInt(value, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(Math.max(n, 1), 50);
};

const parseBefore = (value) => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};

export { isValidObjectId, parseLimit, parseBefore };

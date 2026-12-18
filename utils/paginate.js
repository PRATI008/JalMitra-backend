function paginateAndFilter(items, q, fields, page, limit) {
  let filtered = Array.isArray(items) ? [...items] : [];

  if (q && String(q).trim() !== '') {
    const query = String(q).toLowerCase().trim();
    filtered = filtered.filter((item) =>
      fields.some((fn) => {
        const val = typeof fn === 'function' ? fn(item) : item?.[fn];
        return String(val || '').toLowerCase().includes(query);
      })
    );
  }

  const total = filtered.length;
  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Number(limit) > 0 ? Number(limit) : total || 10;
  const totalPages = Math.max(1, Math.ceil(total / limitNum));
  const start = (pageNum - 1) * limitNum;
  const data = limit ? filtered.slice(start, start + limitNum) : filtered;

  return {
    data,
    total,
    page: pageNum,
    limit: limitNum,
    totalPages
  };
}

module.exports = { paginateAndFilter };


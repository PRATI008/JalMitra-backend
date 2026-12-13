const { readDb, writeDb } = require('../data/store');

// Only this customer's notifications (plus offers), newest 10
function forUser(db, mobile) {
  const owner = (n) =>
    n.userMobile || db.orders.find(o => o.orderId === n.orderId || (n.title || '').includes(o.orderId))?.userDetails?.mobile;
  return (db.notifications || []).filter(n => n.type === 'promo' || (mobile && owner(n) === mobile));
}

exports.getNotifications = (req, res) => {
  const db = readDb();
  res.json({
    success: true,
    data: forUser(db, req.query.mobile).slice(0, 10)
  });
};

exports.markAllRead = (req, res) => {
  const db = readDb();
  forUser(db, req.query.mobile).forEach(n => { n.isRead = true; });
  writeDb(db);
  res.json({
    success: true,
    message: 'All notifications marked as read'
  });
};

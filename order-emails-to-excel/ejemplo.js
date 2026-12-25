/* Fictional sample orders (not real people or shops). */
var OE_EXAMPLE = (function () {
  function mail(subject, day, lines) {
    return ['Subject: ' + subject, 'From: Example Shop <orders@example.com>', 'Date: ' + day + ' Dec 2026 09:14:00 +0000', ''].concat(lines).join('\n');
  }
  function order(no, day, customer, items, total) {
    return mail('New order #' + no, day, ['You have a new order.', 'Order number: ' + no, 'Order date: December ' + day + ', 2026', 'Customer: ' + customer, '', 'Items:']
      .concat(items, ['', 'Shipping: $5.00'], total ? [total, 'Payment: paid by card'] : ['Payment: pending']));
  }
  var emails = [
    order(1042, 3, 'Sample Customer A', ['- 2 x Lavender candle @ $12.00', '- 1 x Oak serving board @ $38.50'], 'Total: $67.50'),
    order(1043, 4, 'Sample Customer B', ['- 3 x Linen napkin set @ $18.00', '- 1 x Lavender candle @ $12.00', '- 1 x Gift card @ $25.00'], 'Total: $96.00'),
    order(1044, 5, 'Sample Customer C', ['- 40 x Beeswax tealight set @ $31.00'], 'Total: $1,245.00'),
    order(1045, 7, 'Sample Customer D', ['- 1 x Oak serving board @ $38.50', '- Custom engraving, free of charge'], 'Total: $43.50'),
    order(1046, 8, 'Sample Customer E', ['- 1 x Linen napkin set @ $18.00'], ''),
    mail('Five ideas for your shop window', 9, ['Hello,', 'This is a newsletter, not an order.', 'It is here to show how a non-matching email is reported.'])
  ];
  return { emails: emails, text: emails.join('\n\n') };
})();
// The field marks a person would make on the first sample email: [name, type, scope, line starts with, value]
OE_EXAMPLE.marks = [
  ['Order #', 'text', 'order', 'Order number:', '1042'],
  ['Order date', 'date', 'order', 'Order date:', 'December 3, 2026'],
  ['Customer', 'text', 'order', 'Customer:', 'Sample Customer A'],
  ['Order total', 'number', 'order', 'Total:', '67.50'],
  ['Product', 'text', 'item', '- 2 x', 'Lavender candle'],
  ['Quantity', 'number', 'item', '- 2 x', '2'],
  ['Item price', 'number', 'item', '- 2 x', '12.00']
];
OE_EXAMPLE.selections = function () {
  var lines = OE_EXAMPLE.emails[0].split('\n');
  return OE_EXAMPLE.marks.map(function (m) {
    var i = 0;
    while (lines[i].indexOf(m[3]) !== 0) i++;
    // Quantity "2" is the one right after the dash.
    return { name: m[0], type: m[1], scope: m[2], line: i, col: lines[i].indexOf(m[4]), len: m[4].length };
  });
};

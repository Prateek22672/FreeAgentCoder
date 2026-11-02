// Works out what a shop order costs.
//
// Rules from the shop:
// - Members get 10% off the goods. Everyone else gets 5% off when they buy 10 or more items.
// - Tax is 8% of the goods after the discount.
// - Delivery is 6.50, and free when the goods cost 50 or more after the discount.
export function calculateOrder(order) {
  let goods = 0;
  let items = 0;
  let discount = 0;
  let tax = 0;
  let delivery = 0;
  let total = 0;

  if (order.customer === 'member') {
    for (let i = 0; i < order.lines.length; i++) {
      const line = order.lines[i];
      goods = goods + line.price * line.quantity;
      items = items + line.quantity;
    }
    discount = goods * 0.1;
    tax = (goods - discount) * 0.08;
    if (goods - discount > 50) {
      delivery = 0;
    } else {
      delivery = 6.5;
    }
    total = goods - discount + tax + delivery;
  } else if (items >= 0) {
    for (let i = 0; i < order.lines.length; i++) {
      const line = order.lines[i];
      goods = goods + line.price * line.quantity;
      items = items + line.quantity;
    }
    if (items >= 10) {
      discount = goods * 0.05;
      tax = (goods - discount) * 0.08;
      if (goods - discount > 50) {
        delivery = 0;
      } else {
        delivery = 6.5;
      }
      total = goods - discount + tax + delivery;
    } else {
      discount = 0;
      tax = goods * 0.08;
      if (goods > 50) {
        delivery = 0;
      } else {
        delivery = 6.5;
      }
      total = goods + tax + delivery;
    }
  }

  return {
    goods: goods,
    items: items,
    discount: discount,
    tax: tax,
    delivery: delivery,
    total: total,
  };
}

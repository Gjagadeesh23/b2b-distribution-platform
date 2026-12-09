const formatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});

export default function reminderMoney(value) {
  return formatter.format(Number(value || 0));
}

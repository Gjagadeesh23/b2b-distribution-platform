function demoPaymentsEnabled() {
  return process.env.NODE_ENV !== "production" && process.env.ENABLE_DEMO_PAYMENTS === "true";
}

function requireDemoPayments(req, res, next) {
  if (demoPaymentsEnabled()) return next();
  return res.status(403).json({ message: "Demo payment recording is disabled. Online payments are unavailable." });
}

function guardPaymentResponse(req, res, next) {
  if (["PAY_NOW", "PAY_PARTIAL"].includes(req.body?.response_type)) {
    return requireDemoPayments(req, res, next);
  }
  return next();
}

module.exports = { demoPaymentsEnabled, requireDemoPayments, guardPaymentResponse };

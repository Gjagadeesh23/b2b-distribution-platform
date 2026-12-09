import { useCallback, useEffect, useRef, useState } from "react";
import api from "../services/api";
import useDemoPayments from "../services/useDemoPayments";
import PayLaterOrders from "../components/PayLaterOrders";
import PaymentReminderDetails from "../components/PaymentReminderDetails";
import PaymentReminderReply from "../components/PaymentReminderReply";
import { useAuth } from "../context/authState";
import { useSearchParams } from "react-router-dom";

const PAYMENT_PREVIEW_LIMIT = 3;

function Payments() {
  const { guest } = useAuth();
  const demoPayments = useDemoPayments();
  const [searchParams] = useSearchParams();
  const pendingRequest = useRef(0);
  const [account, setAccount] = useState(null);
  const [ledger, setLedger] = useState([]);
  const [showAllTransactions, setShowAllTransactions] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [showAllNotifications, setShowAllNotifications] = useState(false);
  const [reminderNotice, setReminderNotice] = useState("");
  const reminderId = searchParams.get("reminder");
  const requestedAccountId = searchParams.get("account");
  const selectedReminder = notifications.find(item => item.id === reminderId);
  const orderedNotifications = selectedReminder
    ? [selectedReminder, ...notifications.filter(item => item !== selectedReminder)]
    : notifications;

  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("UPI");
  const [notes, setNotes] = useState("");

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [downloadingReceiptId, setDownloadingReceiptId] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [metrics, setMetrics] = useState({
    total_payments: 0,
    successful_payments: 0,
    total_amount_collected: 0,
    pending_reminders: 0,
  });

  const [paymentMethods, setPaymentMethods] = useState([]);

  const fetchPaymentData = useCallback(async (accountId) => {
    if (!accountId) return;
    const request = ++pendingRequest.current;

    try {
      setLoading(true);
      setError("");

      const [
        accountResponse,
        ledgerResponse,
        notificationResponse,
        metricsResponse,
      ] = await Promise.all([
        api.get(`/payments/account/${accountId}`),

        api.get(`/payments/account/${accountId}/ledger`),

        api.get(`/payments/account/${accountId}/notifications`),

        api.get(`/payments/account/${accountId}/metrics`),
      ]);

      if (request !== pendingRequest.current) return;
      const accountData =
        accountResponse.data.account ||
        accountResponse.data.data ||
        accountResponse.data;

      setAccount(accountData);

      setLedger(
        ledgerResponse.data.ledger ||
        ledgerResponse.data.data ||
        []
      );

      setNotifications(
        notificationResponse.data.notifications ||
        notificationResponse.data.data ||
        []
      );

      setMetrics(
        metricsResponse.data.metrics || {}
      );

      setPaymentMethods(
        metricsResponse.data.payment_methods || []
      );

    } catch (err) {
      if (request !== pendingRequest.current) return;
      console.error("Failed to load payment data:", err);

      setError(
        err.response?.data?.message ||
        "Unable to load payment information."
      );
    } finally {
      if (request === pendingRequest.current) setLoading(false);
    }
  }, []);


  // Fetch all credit accounts belonging to the logged-in shopkeeper.
  const fetchMyAccounts = useCallback(async () => {
    try {
      setError("");

      const response = await api.get("/payments/my-accounts");

      const accountList = response.data.accounts || [];

      setAccounts(accountList);

      if (accountList.length > 0) {
        const requestedAccount = accountList.find(item => item.credit_account_id === requestedAccountId);
        if (requestedAccountId && !requestedAccount) {
          setSelectedAccountId("");
          setAccount(null);
          setError("This credit account is unavailable for payment. Contact your distributor to review it.");
          setLoading(false);
          return;
        }
        setSelectedAccountId((requestedAccount || accountList[0]).credit_account_id);
      } else {
        setAccount(null);
        setError("No credit accounts found for your account.");
        setLoading(false);
      }

    } catch (err) {
      console.error("Failed to fetch credit accounts:", err);

      setError(
        err.response?.data?.message ||
        "Unable to retrieve your credit accounts."
      );

      setLoading(false);
    }
  }, [requestedAccountId]);


  // Initial account loading.
  useEffect(() => {
    fetchMyAccounts();
  }, [fetchMyAccounts]);


  // Load payment information whenever the selected account changes.
  useEffect(() => {
    if (selectedAccountId) {
      fetchPaymentData(selectedAccountId);
    }
  }, [selectedAccountId, fetchPaymentData]);

  useEffect(() => {
    if (reminderId && !loading) document.getElementById("payment-reminders")?.scrollIntoView();
  }, [reminderId, loading]);


  const filteredLedger = ledger.filter((entry) => {
    const search = searchTerm.toLowerCase();

    const matchesSearch = [
      entry.id,
      entry.reference_id,
      entry.reference_type,
      entry.description,
      entry.entry_type
    ].some((value) =>
      String(value || "").toLowerCase().includes(search)
    );

    const matchesType =
      typeFilter === "ALL" ||
      entry.entry_type === typeFilter;

    const transactionDate = entry.created_at
      ? new Date(entry.created_at)
      : null;

    const matchesStartDate =
      !startDate ||
      (transactionDate &&
        transactionDate >= new Date(`${startDate}T00:00:00`));

    const matchesEndDate =
      !endDate ||
      (transactionDate &&
        transactionDate <= new Date(`${endDate}T23:59:59.999`));

    return (
      matchesSearch &&
      matchesType &&
      matchesStartDate &&
      matchesEndDate
    );
  });

  const transactionTypes = [
    ...new Set(
      ledger
        .map((entry) => entry.entry_type)
        .filter(Boolean)
    )
  ];
  const formatAmount = (value) => {
    return `₹${Number(value || 0).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const formatDate = (date) => {
    if (!date) {
      return "N/A";
    }

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
      return "N/A";
    }

    return parsedDate.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const handlePayment = async (event) => {
    event.preventDefault();

    setError("");
    setSuccess("");

    const paymentAmount = Number(amount);
    const outstandingBalance = Number(
      account?.outstanding_balance ??
      account?.outstandingBalance ??
      account?.current_balance ??
      0
    );

    if (!amount.trim() || !Number.isFinite(paymentAmount) || paymentAmount <= 0) {
      setError("Enter a valid payment amount greater than zero.");
      return;
    }

    if (paymentAmount > outstandingBalance) {
      setError(
        `Payment cannot exceed your outstanding balance of ${formatAmount(
          outstandingBalance
        )}.`
      );
      return;
    }

    try {
      setSubmitting(true);

      const response = await api.post(
        `/payments/account/${selectedAccountId}`,
        {
          amount: paymentAmount,
          payment_method: paymentMethod,
          notes: notes.trim() || null,
        }
      );

      setSuccess(
        response.data.message || "Payment recorded successfully."
      );

      setAmount("");
      setNotes("");

      // Reload account balance, ledger, and notifications.
      await fetchPaymentData(selectedAccountId);
    } catch (err) {
      console.error("Failed to record payment:", err);

      setError(
        err.response?.data?.message ||
        "Unable to record payment. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadReceipt = async (paymentId) => {
    try {
      setError("");
      setDownloadingReceiptId(paymentId);

      const response = await api.get(
        `/payments/account/${selectedAccountId}/receipts/${paymentId}/pdf`,
        {
          responseType: "blob",
        }
      );

      // Create a downloadable PDF
      const pdfBlob = new Blob([response.data], {
        type: "application/pdf",
      });

      const downloadUrl = window.URL.createObjectURL(pdfBlob);

      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = `PAY-${paymentId}.pdf`;

      document.body.appendChild(link);
      link.click();

      document.body.removeChild(link);
      window.URL.revokeObjectURL(downloadUrl);

    } catch (err) {
      console.error("Receipt download failed:", err);

      setError(
        "Unable to download payment receipt. Please try again."
      );
    } finally {
      setDownloadingReceiptId(null);
    }
  };

  if (loading) {
    return (
      <div className="page">
        <h1>Payments</h1>
        <p>Loading payment information...</p>
      </div>
    );
  }

  const creditLimit = Number(
    account?.credit_limit ??
    account?.creditLimit ??
    0
  );

  const outstandingBalance = Number(
    account?.outstanding_balance ??
    account?.outstandingBalance ??
    account?.current_balance ??
    account?.balance ??
    0
  );

  const availableCredit = Number(
    account?.available_credit ??
    account?.availableCredit ??
    creditLimit - outstandingBalance
  );

  return (
    <div className="page payments-page">
      <div className="page-header">
        <div>
          <h1>Payments</h1>
          <p>
            Manage your credit account and payment history.
          </p>
        </div>
      </div>
      <PayLaterOrders dealerId={accounts.find(item => item.credit_account_id === selectedAccountId)?.dealer_id}/>
      {accounts.length > 0 && (
        <div className="payment-section">
          <div className="form-group">
            <label htmlFor="creditAccount">
              Select Distributor Account
            </label>

            <select
              id="creditAccount"
              value={selectedAccountId}
              onChange={(event) => {
                setShowAllNotifications(false);
                setShowAllTransactions(false);
                setReminderNotice("");
                setSelectedAccountId(event.target.value);
              }}
            >
              {accounts.map((item) => (
                <option
                  key={item.credit_account_id}
                  value={item.credit_account_id}
                >
                  {item.distributor_name || item.dealer_id}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {error && (
        <div className="error-message" role="alert">
          {error}
        </div>
      )}

      {success && (
        <div className="success-message" role="status">
          {success}
        </div>
      )}

      {/* CREDIT ACCOUNT */}

      {account && (
        <>
        <div className="payment-account-grid">
          <div className="payment-account-card">
            <span>Credit Limit</span>
            <strong>{formatAmount(creditLimit)}</strong>
          </div>

          <div className="payment-account-card">
            <span>Outstanding Balance</span>
            <strong>
              {formatAmount(outstandingBalance)}
            </strong>
          </div>

          <div className="payment-account-card">
            <span>Available Credit</span>
            <strong>
              {formatAmount(availableCredit)}
            </strong>
            <small>{formatAmount(account.reserved_credit || 0)} reserved for approved deliveries</small>
          </div>
        </div>
        {/* PAYMENT DASHBOARD METRICS */}

        <div className="payment-section">

          <div className="section-header">
            <div>
              <h2>Payment Dashboard</h2>
              <p>Overview of your payment activity.</p>
            </div>
          </div>

          <div className="payment-account-grid">

            <div className="payment-account-card">
              <span>Total Payments</span>
              <strong>
                {metrics.total_payments || 0}
              </strong>
            </div>

            <div className="payment-account-card">
              <span>Successful Payments</span>
              <strong>
                {metrics.successful_payments || 0}
              </strong>
            </div>

            <div className="payment-account-card">
              <span>Total Amount Collected</span>
              <strong>
                {formatAmount(metrics.total_amount_collected)}
              </strong>
            </div>

            <div className="payment-account-card">
              <span>Pending Reminders</span>
              <strong>
                {metrics.pending_reminders || 0}
              </strong>
            </div>

          </div>

          {/* PAYMENT METHOD BREAKDOWN */}

          <div className="section-header">
            <div>
              <h2>Payment Method Breakdown</h2>
              <p>Collection details by payment method.</p>
            </div>
          </div>

          {paymentMethods.length === 0 ? (

            <div className="empty-state">
              No payment records available.
            </div>

          ) : (

            <div className="payment-history-list">

              {paymentMethods.map((method) => (

                <div
                  className="payment-history-row"
                  key={method.payment_method}
                >

                  <div>
                    <strong>
                      {method.payment_method.replaceAll("_", " ")}
                    </strong>

                    <small>
                      {method.payment_count} Transactions
                    </small>
                  </div>

                  <div>
                    <strong>
                      {formatAmount(method.total_amount)}
                    </strong>
                  </div>

                </div>

              ))}

            </div>

          )}  
        </div>
        </>
      )}

      {/* RECORD PAYMENT */}

      {demoPayments ? <div className="payment-section">
        <div className="section-header">
          <div>
            <h2>Record a demo payment</h2>
            <p>
              Simulate a payment against outstanding credit. No money is transferred.
            </p>
          </div>
        </div>

        <form onSubmit={handlePayment} className="payment-form">
          <div className="form-group">
            <label htmlFor="paymentAmount">
              Payment Amount (₹)
            </label>

            <input
              id="paymentAmount"
              type="number"
              min="0.01"
              max={outstandingBalance}
              step="0.01"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="Enter payment amount"
              disabled={submitting || outstandingBalance <= 0}
              required
            />

            <small>
              Outstanding balance:{" "}
              {formatAmount(outstandingBalance)}
            </small>
          </div>

          <div className="form-group">
            <label htmlFor="paymentMethod">
              Payment Method
            </label>

            <select
              id="paymentMethod"
              value={paymentMethod}
              onChange={(event) =>
                setPaymentMethod(event.target.value)
              }
              disabled={submitting}
            >
              <option value="UPI">UPI</option>
              <option value="CASH">Cash</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="paymentNotes">
              Notes (Optional)
            </label>

            <textarea
              id="paymentNotes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Add payment notes"
              rows="3"
              disabled={submitting}
            />
          </div>

          <button
            type="submit"
            disabled={
              submitting ||
              !amount.trim() ||
              outstandingBalance <= 0
            }
          >
            {submitting ? "Recording Payment..." : "Record Payment"}
          </button>
        </form>
      </div> : <p className="payment-section">Online payment recording is unavailable. You can still review balances and payment history.</p>}

      {/* PAYMENT NOTIFICATIONS */}

      <div className="payment-section" id="payment-reminders">
        <div className="section-header">
          <div>
            <h2>Payment Notifications</h2>
            <p>
              Payment reminders and requests from your distributor.
            </p>
          </div>
          {notifications.length > PAYMENT_PREVIEW_LIMIT && (
            <button
              className="commerce-secondary"
              type="button"
              aria-controls="payment-notification-list"
              aria-expanded={showAllNotifications}
              onClick={() => setShowAllNotifications(previous => !previous)}
            >
              {showAllNotifications ? "Show less" : `View all (${notifications.length})`}
            </button>
          )}
        </div>

        {reminderNotice && <p className="success-message" role="status">{reminderNotice}</p>}
        {notifications.length === 0 ? (
          <div className="empty-state">
            <h3>No payment notifications</h3>
            <p>
              You currently have no payment reminders.
            </p>
          </div>
        ) : (
          <div className="notification-list" id="payment-notification-list">
            {(showAllNotifications ? orderedNotifications : orderedNotifications.slice(0, PAYMENT_PREVIEW_LIMIT)).map((notification, index) => (
              <div
                className="notification-card"
                key={
                  notification.id ||
                  notification.notification_id ||
                  index
                }
              >
                <div>
                  <strong>
                    {notification.title || notification.distributor_name || "Payment Reminder"}
                  </strong>

                  {notification.amount_due == null && <p>
                    {notification.message ||
                      notification.notes ||
                      "Payment notification"}
                  </p>}

                  <PaymentReminderDetails reminder={notification} />

                  <small>
                    {formatDate(
                      notification.sent_at || notification.created_at ||
                      notification.createdAt
                    )}
                  </small>
                  {!guest && ["SENT", "AWAITING_RESPONSE"].includes(notification.status) && Number(notification.amount_due) > 0 && (
                    <PaymentReminderReply reminder={notification} onReplied={async data => {
                      setReminderNotice(data.message);
                      await fetchPaymentData(selectedAccountId);
                      window.dispatchEvent(new Event("supplylane:payment-reminder-updated"));
                    }} />
                  )}
                </div>

                <div>
                  <span className="notification-status">
                    {notification.status || "SCHEDULED"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      

      {/* PAYMENT HISTORY */}

      <div className="payment-section">

        <div className="section-header">
          <div>
            <h2>Payment History</h2>
            <p>
              Track and search your previous transactions.
            </p>
          </div>

          {filteredLedger.length > PAYMENT_PREVIEW_LIMIT ? (
            <button
              className="commerce-secondary"
              type="button"
              aria-controls="payment-history-list"
              aria-expanded={showAllTransactions}
              onClick={() => setShowAllTransactions(previous => !previous)}
            >
              {showAllTransactions ? "Show less" : `View all (${filteredLedger.length})`}
            </button>
          ) : (
            <strong>{filteredLedger.length} Transactions</strong>
          )}
        </div>

        {/* FILTERS */}

        <div className="payment-filters">

          <input
            type="text"
            placeholder="Search transaction..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            <option value="ALL">All Transaction Types</option>

            {transactionTypes.map((type) => (
              <option key={type} value={type}>
                {type.replaceAll("_", " ")}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />

          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />

          <button
            type="button"
            onClick={() => {
              setSearchTerm("");
              setTypeFilter("ALL");
              setStartDate("");
              setEndDate("");
            }}
          >
            Reset Filters
          </button>

        </div>

        {/* TRANSACTIONS */}

        {filteredLedger.length === 0 ? (

          <div className="empty-state">
            <h3>No transactions found</h3>
            <p>
              Try changing your search or filters.
            </p>
          </div>

        ) : (

          <div className="payment-history-list" id="payment-history-list">

            {(showAllTransactions ? filteredLedger : filteredLedger.slice(0, PAYMENT_PREVIEW_LIMIT)).map((entry) => (

              <div
                className="payment-history-row"
                key={entry.id}
              >

                <div>
                  <strong>
                    {(entry.entry_type || "TRANSACTION")
                      .replaceAll("_", " ")}
                  </strong>

                  <span>
                    {entry.description || "Account transaction"}
                  </span>

                  <small>
                    Reference: {entry.reference_id || "N/A"}
                  </small>

                  <small>
                    {formatDate(entry.created_at)}
                  </small>
                </div>

                <div>
                  <strong>
                    {formatAmount(entry.amount)}
                  </strong>

                  <small>
                    Balance after transaction:{" "}
                    {formatAmount(entry.new_balance)}
                  </small>

                  {entry.entry_type === "PAYMENT" &&
                    entry.reference_type === "PAYMENT" &&
                    entry.reference_id && (
                      <button
                        type="button"
                        onClick={() =>
                          handleDownloadReceipt(entry.reference_id)
                        }
                        disabled={
                          downloadingReceiptId === entry.reference_id
                        }
                      >
                        {downloadingReceiptId === entry.reference_id
                          ? "Downloading..."
                          : "Download Receipt"}
                      </button>
                    )}
                </div>

              </div>

            ))}

          </div>

        )}

      </div>
    </div>
  );
}

export default Payments;

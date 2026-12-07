const app = require("./app");
const startNotificationScheduler = require("./src/services/notificationScheduler");
startNotificationScheduler();

const PORT = Number(process.env.PORT || 5000);

const server = app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});

server.on("close", () => {
    console.log("SERVER CLOSED");
});

server.on("error", (error) => {
    console.error("SERVER ERROR:", error);
});

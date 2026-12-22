import Redis from "ioredis";

const redisConnection = new Redis({
  host: "127.0.0.1",
  port: 6380,
  maxRetriesPerRequest: null,
});

redisConnection.on("connect", () => {
  console.log("BullMQ Redis connected");
});

redisConnection.on("error", (error) => {
  console.error("Redis connection error:", error);
});

export default redisConnection;
/** Stands where the hub's relay stands: passes bytes between the browser and the test, which plays the hub. */
import { connect } from "node:net";

const socket = connect(process.env.HUB_SOCKET);
socket.on("error", () => process.exit(1));
socket.on("close", () => process.exit(0));
process.stdin.on("end", () => process.exit(0));
process.stdin.pipe(socket);
socket.pipe(process.stdout);

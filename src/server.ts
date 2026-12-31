import { app } from "./app.js";
import { env } from "./config/env.js";
import { initializeServices } from "./lib/bootstrap.js";

export default app;

if (process.env.VERCEL !== "1") {
	const main = async () => {
		await initializeServices();

		app.listen(env.port, "0.0.0.0", () => {
			console.log(`Server running on port ${env.port}`);
		});
	};
	main().catch((error: unknown) => {
		console.error("Failed to start server", error);
		process.exitCode = 1;
	});
}

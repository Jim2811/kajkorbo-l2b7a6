import "dotenv/config";

const required = (name: string): string => {
	const value = process.env[name];

	if (!value) {
		throw new Error(`${name} is required`);
	}

	return value;
};

const optionalPort = (name: string, fallback: number): number => {
	const value = process.env[name];
	if (!value) {
		return fallback;
	}

	const port = Number(value);
	if (!Number.isInteger(port) || port < 0 || port >= 65536) {
		throw new Error(`${name} must be a valid port number`);
	}

	return port;
};

const optionalBoolean = (name: string, fallback: boolean): boolean => {
	const value = process.env[name];
	if (!value) {
		return fallback;
	}

	if (value !== "true" && value !== "false") {
		throw new Error(`${name} must be true or false`);
	}

	return value === "true";
};

const port = optionalPort("PORT", 3000);

const frontendOrigins = (
	process.env.FRONTEND_URLS ?? "http://localhost:3000,http://localhost:5173"
)
	.split(",")
	.map((origin) => origin.trim())
	.filter(Boolean);

const jwtAccessSecret = process.env.JWT_ACCESS_SECRET ?? required("JWT_SECRET");
const jwtRefreshSecret =
	process.env.JWT_REFRESH_SECRET ??
	process.env.JWT_SECRET ??
	required("JWT_SECRET");

if (process.env.NODE_ENV === "production") {
	if (jwtAccessSecret.length < 32 || jwtRefreshSecret.length < 32) {
		throw new Error(
			"JWT access and refresh secrets must be at least 32 characters in production",
		);
	}
}

const stripeTeamCapacityUnitAmount = Number(
	process.env.STRIPE_TEAM_CAPACITY_UNIT_AMOUNT ?? 1000,
);

const emailProvider =
	process.env.EMAIL_PROVIDER ??
	(process.env.RESEND_API_KEY ? "resend" : "smtp");
if (emailProvider !== "resend" && emailProvider !== "smtp") {
	throw new Error("EMAIL_PROVIDER must be resend or smtp");
}

const smtpUser = process.env.SMTP_USER;
const smtpPassword = process.env.SMTP_PASSWORD;
if (emailProvider === "smtp" && (!smtpUser || !smtpPassword)) {
	throw new Error(
		"SMTP_USER and SMTP_PASSWORD are required when EMAIL_PROVIDER is smtp",
	);
}
const smtpPort = optionalPort("SMTP_PORT", 587);
const emailFrom =
	emailProvider === "resend"
		? required("EMAIL_FROM")
		: (process.env.SMTP_FROM ?? smtpUser);
if (!emailFrom) {
	throw new Error(
		"SMTP_FROM or SMTP_USER is required when EMAIL_PROVIDER is smtp",
	);
}
const resendApiKey =
	emailProvider === "resend" ? required("RESEND_API_KEY") : undefined;

if (
	process.env.NODE_ENV === "production" &&
	!process.env.REDIS_URL &&
	!process.env.REDIS_HOST &&
	!process.env.REEDIS_HOST
) {
	throw new Error("REDIS_URL or REDIS_HOST is required in production");
}

if (
	!Number.isInteger(stripeTeamCapacityUnitAmount) ||
	stripeTeamCapacityUnitAmount <= 0
) {
	throw new Error(
		"STRIPE_TEAM_CAPACITY_UNIT_AMOUNT must be a positive integer in the smallest currency unit",
	);
}

export const env = {
	databaseUrl: required("DATABASE_URL"),
	jwt_access_secret: jwtAccessSecret,
	jwt_refresh_secret: jwtRefreshSecret,
	jwt_access_expires_in:
		process.env.JWT_ACCESS_EXPIRES_IN ?? process.env.JWT_EXPIRES_IN ?? "1d",
	jwt_refresh_expires_in: process.env.JWT_REFRESH_EXPIRES_IN ?? "7d",
	port,
	frontendOrigins,
	googleClientId: required("GOOGLE_CLIENT_ID"),
	googleClientSecret: required("GOOGLE_CLIENT_SECRET"),
	redis_url: process.env.REDIS_URL,
	redis_user: process.env.REDIS_USER ?? process.env.REEDIS_USER,
	redis_password: process.env.REDIS_PASSWORD ?? process.env.REEDIS_PASSWORD,
	redis_host: process.env.REDIS_HOST ?? process.env.REEDIS_HOST ?? "localhost",
	redis_port: optionalPort(
		"REDIS_PORT",
		Number(process.env.REEDIS_PORT ?? 6379),
	),
	redis_tls: optionalBoolean("REDIS_TLS", false),
	super_admin_name: required("SUPER_ADMIN_NAME"),
	super_admin_email: required("SUPER_ADMIN_EMAIL"),
	super_admin_pass: required("SUPER_ADMIN_PASS"),
	email: {
		provider: emailProvider,
		resendApiKey,
		from: emailFrom,
	},
	smtp: {
		host: process.env.SMTP_HOST ?? "smtp.gmail.com",
		port: smtpPort,
		secure: optionalBoolean("SMTP_SECURE", smtpPort === 465),
		user: smtpUser,
		password: smtpPassword,
		from: emailFrom,
	},
	cloudinary: {
		cloudName: required("CLOUDINARY_CLOUD_NAME"),
		apiKey: required("CLOUDINARY_API_KEY"),
		apiSecret: required("CLOUDINARY_API_SECRET"),
	},
	stripe: {
		secretKey: required("STRIPE_SECRET_KEY"),
		webhookSecret: required("STRIPE_WEBHOOK_SECRET"),
		teamCapacityUnitAmount: stripeTeamCapacityUnitAmount,
		currency: process.env.STRIPE_CURRENCY ?? "usd",
		successUrl: required("STRIPE_CHECKOUT_SUCCESS_URL"),
		cancelUrl: required("STRIPE_CHECKOUT_CANCEL_URL"),
	},
};

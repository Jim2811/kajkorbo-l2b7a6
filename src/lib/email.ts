import nodemailer from "nodemailer";
import { env } from "../config/env.js";

const transporter =
	env.email.provider === "smtp"
		? nodemailer.createTransport({
				host: env.smtp.host,
				port: env.smtp.port,
				secure: env.smtp.secure,
				requireTLS: !env.smtp.secure,
				auth: {
					user: env.smtp.user,
					pass: env.smtp.password,
				},
				connectionTimeout: 10_000,
				greetingTimeout: 10_000,
				socketTimeout: 20_000,
			})
		: undefined;

const deliverEmail = async (message: {
	to: string;
	subject: string;
	text: string;
	html: string;
}) => {
	if (env.email.provider === "resend") {
		const response = await fetch("https://api.resend.com/emails", {
			method: "POST",
			headers: {
				Authorization: `Bearer ${env.email.resendApiKey}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				from: env.email.from,
				to: [message.to],
				subject: message.subject,
				text: message.text,
				html: message.html,
			}),
			signal: AbortSignal.timeout(15_000),
		});

		if (!response.ok) {
			const details = (await response.text()).slice(0, 400);
			throw new Error(
				`Resend email API returned ${response.status}: ${details}`,
			);
		}
		return;
	}

	if (!transporter) {
		throw new Error("SMTP transporter is not configured");
	}

	await transporter.sendMail({
		from: env.email.from,
		...message,
	});
};

const escapeHtml = (value: string) =>
	value.replace(/[&<>"']/g, (character) => {
		const entities: Record<string, string> = {
			"&": "&amp;",
			"<": "&lt;",
			">": "&gt;",
			'"': "&quot;",
			"'": "&#39;",
		};
		return entities[character] ?? character;
	});

export const sendPasswordResetOtp = async (email: string, otp: string) => {
	await deliverEmail({
		to: email,
		subject: "Your Kajkorbo password reset OTP",
		text: `Your password reset OTP is ${otp}. It expires in 10 minutes.`,
		html: `
			<p>Your Kajkorbo password reset OTP is:</p>
			<h2>${otp}</h2>
			<p>This OTP expires in 10 minutes.</p>
		`,
	});
};

export const sendEmailVerificationOtp = async (email: string, otp: string) => {
	await deliverEmail({
		to: email,
		subject: "Verify your Kajkorbo email address",
		text: `Your Kajkorbo email verification OTP is ${otp}. It expires in 10 minutes.`,
		html: `
			<p>Your Kajkorbo email verification OTP is:</p>
			<h2>${otp}</h2>
			<p>This OTP expires in 10 minutes.</p>
		`,
	});
};

export const sendWelcomeEmail = async (email: string, name: string) => {
	const safeName = escapeHtml(name);
	await deliverEmail({
		to: email,
		subject: "Welcome to Kajkorbo",
		text: `Welcome to Kajkorbo, ${name}! Your email has been verified and your account is ready to use.`,
		html: `
			<p>Welcome to Kajkorbo, ${safeName}!</p>
			<p>Your email has been verified and your account is ready to use.</p>
		`,
	});
};

export const sendOrganizationInvitation = async (
	email: string,
	organizationName: string,
	invitationUrl: string,
) => {
	const safeOrganizationName = escapeHtml(organizationName);
	const safeInvitationUrl = escapeHtml(invitationUrl);
	await deliverEmail({
		to: email,
		subject: `Invitation to join ${organizationName} on Kajkorbo`,
		text: `You have been invited to join ${organizationName} on Kajkorbo. Accept the invitation: ${invitationUrl}`,
		html: `
			<p>You have been invited to join <strong>${safeOrganizationName}</strong> on Kajkorbo.</p>
			<p><a href="${safeInvitationUrl}">Accept the invitation</a></p>
			<p>This invitation expires in seven days.</p>
		`,
	});
};

import bcrypt from "bcryptjs";
import { z } from "zod";
import type { Prisma } from "../../generated/prisma/client.js";
import {
	MemberStatus,
	PlanType,
	Provider,
	Role,
} from "../../generated/prisma/enums.js";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";

type SeedAccount = {
	name: string;
	email: string;
	password: string;
	role: Role;
	organization?: {
		name: string;
		email: string;
	};
};

const requiredSeedValue = (name: string): string => {
	const value = process.env[name];
	if (!value?.trim()) {
		throw new Error(`${name} is required to seed accounts`);
	}
	return value.trim();
};

const requiredSeedEmail = (name: string): string => {
	const email = requiredSeedValue(name).toLowerCase();
	if (!z.string().email().safeParse(email).success) {
		throw new Error(`${name} must be a valid email address`);
	}
	return email;
};

const requiredSeedPassword = (name: string): string => {
	const value = process.env[name];
	if (!value || value.length < 6) {
		throw new Error(`${name} must be at least 6 characters`);
	}
	return value;
};

const createOwnerOrganization = async (
	transaction: Prisma.TransactionClient,
	ownerId: string,
	organization: NonNullable<SeedAccount["organization"]>,
) => {
	const existingOrganization = await transaction.organization.findUnique({
		where: { ownerId },
		select: { id: true },
	});

	if (existingOrganization) {
		return;
	}

	const createdOrganization = await transaction.organization.create({
		data: {
			name: organization.name,
			email: organization.email,
			ownerId,
			plan: PlanType.FREE,
		},
		select: { id: true },
	});

	await transaction.organizationMember.create({
		data: {
			organizationId: createdOrganization.id,
			userId: ownerId,
			role: Role.ORG_OWNER,
			status: MemberStatus.ACTIVE,
		},
	});

	await transaction.organizationEntitlement.create({
		data: { organizationId: createdOrganization.id },
	});
};

const seedAccount = async (account: SeedAccount) => {
	const normalizedEmail = account.email.trim().toLowerCase();
	const hashedPassword = await bcrypt.hash(account.password, 10);

	if (!z.string().email().safeParse(normalizedEmail).success) {
		throw new Error(`The configured email for role ${account.role} is invalid`);
	}

	await prisma.$transaction(async (transaction) => {
		const user = await transaction.uSER.upsert({
			where: { email: normalizedEmail },
			create: {
				name: account.name,
				email: normalizedEmail,
				password: hashedPassword,
				provider: Provider.LOCAL,
				role: account.role,
				canCreateOrganization: false,
				isVerified: true,
			},
			update: {
				isVerified: true,
				canCreateOrganization: false,
			},
			select: { id: true, role: true },
		});

		if (user.role !== account.role) {
			throw new Error(
				`Cannot seed role ${account.role}: configured email already belongs to role ${user.role}`,
			);
		}

		if (account.organization) {
			await createOwnerOrganization(transaction, user.id, account.organization);
		}
	});

	console.log(`Seed account is ready for role ${account.role}.`);
};

export const seedSuperAdmin = async () => {
	await seedAccount({
		name: env.super_admin_name,
		email: env.super_admin_email,
		password: env.super_admin_pass,
		role: Role.SUPER_ADMIN,
	});
};

export const seedAllAccounts = async () => {
	const superAdmin: SeedAccount = {
		name: env.super_admin_name,
		email: env.super_admin_email,
		password: env.super_admin_pass,
		role: Role.SUPER_ADMIN,
	};
	const organizationOwner: SeedAccount = {
		name: requiredSeedValue("SEED_ORG_OWNER_NAME"),
		email: requiredSeedEmail("SEED_ORG_OWNER_EMAIL"),
		password: requiredSeedPassword("SEED_ORG_OWNER_PASS"),
		role: Role.ORG_OWNER,
		organization: {
			name: requiredSeedValue("SEED_ORG_NAME"),
			email: requiredSeedEmail("SEED_ORG_EMAIL"),
		},
	};
	const user: SeedAccount = {
		name: requiredSeedValue("SEED_USER_NAME"),
		email: requiredSeedEmail("SEED_USER_EMAIL"),
		password: requiredSeedPassword("SEED_USER_PASS"),
		role: Role.USER,
	};
	const accounts = [superAdmin, organizationOwner, user];

	const uniqueEmails = new Set(
		accounts.map((account) => account.email.trim().toLowerCase()),
	);
	if (uniqueEmails.size !== accounts.length) {
		throw new Error("Each seeded account must use a different email address");
	}

	await seedAccount(superAdmin);
	await seedAccount(organizationOwner);
	await seedAccount(user);
};

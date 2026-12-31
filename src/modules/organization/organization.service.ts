import { randomUUID } from "node:crypto";
import {
	InvitationStatus,
	MemberStatus,
	PlanType,
	Role,
} from "../../../generated/prisma/enums.js";
import { env } from "../../config/env.js";
import {
	deleteImage,
	getPublicIdFromImageUrl,
	uploadImage,
} from "../../lib/cloudinary.js";
import { sendOrganizationInvitation } from "../../lib/email.js";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../utils/AppError.js";
import type {
	IAddTeamMemberPayload,
	IAssignTeamLeaderPayload,
	ICreateOrganizationPayload,
	ICreateTeamPayload,
	IHireOrganizationMemberPayload,
	IUpdateOrganizationPayload,
} from "./organization.interface.js";

const createOrganization = async (
	userId: string,
	payload: ICreateOrganizationPayload,
) => {
	return prisma.$transaction(
		async (transaction) => {
			const user = await transaction.uSER.findUnique({
				where: { id: userId },
				select: {
					role: true,
					status: true,
					deletedAt: true,
					canCreateOrganization: true,
				},
			});

			if (
				!user ||
				user.role !== Role.USER ||
				!user.canCreateOrganization ||
				user.status !== "ACTIVE" ||
				user.deletedAt
			) {
				throw new AppError(
					403,
					"Only eligible users can create an organization",
				);
			}

			const ownedOrganizationCount = await transaction.organization.count({
				where: {
					ownerId: userId,
					deletedAt: null,
				},
			});

			if (ownedOrganizationCount >= 1) {
				throw new AppError(409, "Each user can own only one organization");
			}

			const existingOrganization = await transaction.organization.findUnique({
				where: { email: payload.email },
			});

			if (existingOrganization) {
				throw new AppError(
					409,
					"An organization with this email already exists",
				);
			}

			const organization = await transaction.organization.create({
				data: {
					...payload,
					ownerId: userId,
					plan: PlanType.FREE,
				},
			});

			await transaction.organizationMember.create({
				data: {
					organizationId: organization.id,
					userId,
					role: Role.ORG_OWNER,
					status: MemberStatus.ACTIVE,
				},
			});

			await transaction.organizationEntitlement.create({
				data: { organizationId: organization.id },
			});

			await transaction.uSER.update({
				where: { id: userId },
				data: { role: Role.ORG_OWNER },
			});

			return organization;
		},
		{ isolationLevel: "Serializable" },
	);
};

const listPublicOrganizations = async (search?: string) => {
	const normalizedSearch = search?.trim();

	return prisma.organization.findMany({
		where: {
			status: "ACTIVE",
			isSuspended: false,
			deletedAt: null,
			...(normalizedSearch
				? {
						OR: [
							{ name: { contains: normalizedSearch, mode: "insensitive" } },
							{
								description: {
									contains: normalizedSearch,
									mode: "insensitive",
								},
							},
						],
					}
				: {}),
		},
		select: {
			id: true,
			name: true,
			description: true,
			logo: true,
			slug: true,
			plan: true,
			createdAt: true,
		},
		orderBy: { name: "asc" },
	});
};

const hireOrganizationMember = async (
	organizationId: string,
	ownerId: string,
	payload: IHireOrganizationMemberPayload,
) => {
	const { invitation, organizationName, email } = await prisma.$transaction(async (transaction) => {
		const organization = await transaction.organization.findFirst({
			where: {
				id: organizationId,
				ownerId,
				status: "ACTIVE",
				deletedAt: null,
			},
		});

		if (!organization) {
			throw new AppError(
				403,
				"Only the active owner can manage this organization",
			);
		}

		const ownerMembership = await transaction.organizationMember.findFirst({
			where: {
				organizationId,
				userId: ownerId,
				role: Role.ORG_OWNER,
				status: MemberStatus.ACTIVE,
				deletedAt: null,
			},
		});

		if (!ownerMembership) {
			throw new AppError(
				403,
				"Only the organization owner can hire organization members",
			);
		}

		const user = await transaction.uSER.findFirst({
			where: { email: payload.email, deletedAt: null },
		});

		if (!user) {
			throw new AppError(404, "User not found");
		}

		if (user.id === ownerId || user.role !== Role.USER) {
			throw new AppError(
				409,
				"Only an individual USER account can be invited to this organization",
			);
		}

		const existingMembership = await transaction.organizationMember.findUnique({
			where: {
				organizationId_userId: {
					organizationId,
					userId: user.id,
				},
			},
		});

		if (
			existingMembership &&
			existingMembership.status === MemberStatus.ACTIVE &&
			existingMembership.deletedAt === null
		) {
			throw new AppError(409, "User is already a member of this organization");
		}

		const existingInvitation =
			await transaction.organizationInvitation.findFirst({
				where: {
					organizationId,
					invitedEmail: user.email,
					status: InvitationStatus.PENDING,
				},
			});

		const invitationData = {
			invitedUserId: user.id,
			invitedEmail: user.email,
			invitedById: ownerId,
			token: randomUUID(),
			status: InvitationStatus.PENDING,
			expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
		};
		const invitation = existingInvitation
			? await transaction.organizationInvitation.update({
					where: { id: existingInvitation.id },
					data: invitationData,
				})
			: await transaction.organizationInvitation.create({
					data: { organizationId, ...invitationData },
				});

		return { invitation, organizationName: organization.name, email: user.email };
	});

	const invitationUrl = new URL(
		"/invitations/accept",
		env.frontendOrigins[0] ?? "http://localhost:3000",
	);
	invitationUrl.searchParams.set("token", invitation.token);
	try {
		await sendOrganizationInvitation(email, organizationName, invitationUrl.toString());
	} catch (error) {
		console.error("Organization invitation was created but email delivery failed", error);
		throw new AppError(
			503,
			"The invitation was created, but its email could not be delivered. Retry the invitation to send a new link.",
		);
	}
	return invitation;
};

const acceptOrganizationInvitation = async (token: string, userId: string) => {
	return prisma.$transaction(async (transaction) => {
		const invitation = await transaction.organizationInvitation.findUnique({
			where: { token },
			include: { organization: true },
		});
		if (!invitation || invitation.status !== InvitationStatus.PENDING) {
			throw new AppError(404, "Invitation not found or no longer active");
		}
		if (invitation.expiresAt <= new Date()) {
			throw new AppError(410, "This invitation has expired. Ask the owner to send another.");
		}

		const user = await transaction.uSER.findUnique({
			where: { id: userId },
			select: {
				id: true,
				email: true,
				role: true,
				status: true,
				isVerified: true,
				deletedAt: true,
			},
		});
		if (
			!user ||
			user.role !== Role.USER ||
			user.status !== "ACTIVE" ||
			user.deletedAt ||
			!user.isVerified
		) {
			throw new AppError(403, "An active, verified USER account is required to accept an invitation");
		}
		if (
			user.email.toLowerCase() !== invitation.invitedEmail.toLowerCase() ||
			(invitation.invitedUserId && invitation.invitedUserId !== user.id)
		) {
			throw new AppError(403, "This invitation was sent to a different email address");
		}
		if (
			invitation.organization.status !== "ACTIVE" ||
			invitation.organization.deletedAt
		) {
			throw new AppError(409, "This organization is not accepting invitations");
		}

		const existingMembership = await transaction.organizationMember.findUnique({
			where: {
				organizationId_userId: {
					organizationId: invitation.organizationId,
					userId: user.id,
				},
			},
		});
		if (
			existingMembership?.status === MemberStatus.ACTIVE &&
			!existingMembership.deletedAt
		) {
			throw new AppError(409, "You are already a member of this organization");
		}

		const membership = existingMembership
			? await transaction.organizationMember.update({
					where: { id: existingMembership.id },
					data: {
						role: Role.ORG_MEMBER,
						status: MemberStatus.ACTIVE,
						joinedAt: new Date(),
						deletedAt: null,
					},
				})
			: await transaction.organizationMember.create({
					data: {
						organizationId: invitation.organizationId,
						userId: user.id,
						role: Role.ORG_MEMBER,
						status: MemberStatus.ACTIVE,
						joinedAt: new Date(),
					},
				});

		await transaction.organizationInvitation.update({
			where: { id: invitation.id },
			data: { status: InvitationStatus.ACCEPTED, acceptedAt: new Date() },
		});
		const updatedUser = await transaction.uSER.update({
			where: { id: user.id },
			data: { role: Role.ORG_MEMBER, canCreateOrganization: false },
			omit: { password: true },
		});

		return {
			organization: invitation.organization,
			membership,
			user: updatedUser,
		};
	});
};

const updateOrganization = async (
	organizationId: string,
	ownerId: string,
	payload: IUpdateOrganizationPayload,
) => {
	const organization = await prisma.organization.findFirst({
		where: {
			id: organizationId,
			ownerId,
			status: "ACTIVE",
			deletedAt: null,
		},
	});

	if (!organization) {
		throw new AppError(404, "Active organization not found");
	}

	if (payload.email && payload.email !== organization.email) {
		const organizationWithEmail = await prisma.organization.findUnique({
			where: { email: payload.email },
			select: { id: true },
		});

		if (organizationWithEmail && organizationWithEmail.id !== organizationId) {
			throw new AppError(409, "An organization with this email already exists");
		}
	}

	return prisma.organization.update({
		where: { id: organizationId },
		data: payload,
	});
};

const uploadOrganizationLogo = async (
	organizationId: string,
	ownerId: string,
	file: Express.Multer.File,
) => {
	const organization = await prisma.organization.findFirst({
		where: {
			id: organizationId,
			ownerId,
			status: "ACTIVE",
			deletedAt: null,
		},
		select: { id: true, logo: true, logoPublicId: true },
	});
	if (!organization) {
		throw new AppError(404, "Active organization not found");
	}

	const uploadedImage = await uploadImage(file.buffer, "kajkorbo/organizations");
	const updatedOrganization = await (async () => {
		try {
			return await prisma.organization.update({
				where: { id: organizationId },
				data: {
					logo: uploadedImage.secure_url,
					logoPublicId: uploadedImage.public_id,
				},
			});
		} catch (error) {
			try {
				await deleteImage(uploadedImage.public_id);
			} catch (cleanupError) {
				console.error("Failed to clean up an unlinked organization logo", cleanupError);
			}
			throw error;
		}
	})();

	const oldPublicId =
		organization.logoPublicId ??
		(organization.logo ? getPublicIdFromImageUrl(organization.logo) : null);
	if (oldPublicId && oldPublicId !== uploadedImage.public_id) {
		try {
			await deleteImage(oldPublicId);
		} catch (error) {
			console.error("Failed to remove the previous organization logo", error);
		}
	}
	return updatedOrganization;
};

const deactivateOrganization = async (
	organizationId: string,
	ownerId: string,
) => {
	const organization = await prisma.organization.findFirst({
		where: {
			id: organizationId,
			ownerId,
			status: "ACTIVE",
			deletedAt: null,
		},
		select: { id: true },
	});

	if (!organization) {
		throw new AppError(404, "Active organization not found");
	}

	return prisma.organization.update({
		where: { id: organization.id },
		data: {
			status: "DEACTIVATED",
			isSuspended: false,
			deletedAt: new Date(),
		},
	});
};

const createTeam = async (
	organizationId: string,
	ownerId: string,
	payload: ICreateTeamPayload,
) => {
	return prisma.$transaction(
		async (transaction) => {
			const organization = await transaction.organization.findFirst({
				where: {
					id: organizationId,
					ownerId,
					status: "ACTIVE",
					deletedAt: null,
				},
				select: { id: true },
			});

			if (!organization) {
				throw new AppError(
					403,
					"Only the active owner can manage this organization",
				);
			}

			const entitlement = await transaction.organizationEntitlement.findUnique({
				where: { organizationId },
			});

			if (!entitlement) {
				throw new AppError(409, "Organization team capacity is not configured");
			}

			const availableCapacity =
				entitlement.freeTeamCapacity +
				entitlement.purchasedTeamCapacity -
				entitlement.usedTeamCapacity;

			if (availableCapacity <= 0) {
				throw new AppError(
					409,
					"No team capacity is available. Purchase additional capacity first.",
				);
			}

			const existingTeam = await transaction.team.findFirst({
				where: {
					organizationId,
					name: payload.name,
					deletedAt: null,
				},
				select: { id: true },
			});

			if (existingTeam) {
				throw new AppError(409, "A team with this name already exists");
			}

			const team = await transaction.team.create({
				data: { organizationId, ...payload },
			});

			await transaction.organizationEntitlement.update({
				where: { organizationId },
				data: { usedTeamCapacity: { increment: 1 } },
			});

			return team;
		},
		{ isolationLevel: "Serializable" },
	);
};

const deleteTeam = async (teamId: string, ownerId: string) => {
	return prisma.$transaction(async (transaction) => {
		const team = await transaction.team.findFirst({
			where: {
				id: teamId,
				organization: { ownerId, status: "ACTIVE", deletedAt: null },
				status: { not: "DELETED" },
				deletedAt: null,
			},
			select: { id: true, organizationId: true },
		});

		if (!team) {
			throw new AppError(404, "Active team not found");
		}

		const deletedTeam = await transaction.team.update({
			where: { id: team.id },
			data: { status: "DELETED", deletedAt: new Date() },
		});

		await transaction.organizationEntitlement.updateMany({
			where: {
				organizationId: team.organizationId,
				usedTeamCapacity: { gt: 0 },
			},
			data: { usedTeamCapacity: { decrement: 1 } },
		});

		return deletedTeam;
	});
};

const addTeamMember = async (
	teamId: string,
	ownerId: string,
	payload: IAddTeamMemberPayload,
) => {
	return prisma.$transaction(async (transaction) => {
		const team = await transaction.team.findFirst({
			where: {
				id: teamId,
				status: "ACTIVE",
				deletedAt: null,
				organization: { ownerId, status: "ACTIVE", deletedAt: null },
			},
			select: { id: true, organizationId: true },
		});

		if (!team) {
			throw new AppError(404, "Active team not found");
		}

		const member = await transaction.organizationMember.findFirst({
			where: {
				organizationId: team.organizationId,
				userId: payload.userId,
				status: "ACTIVE",
				deletedAt: null,
			},
			select: { userId: true },
		});

		if (!member) {
			throw new AppError(409, "User must be an active organization member");
		}

		const existingTeamMember = await transaction.teamMember.findUnique({
			where: { teamId_userId: { teamId, userId: payload.userId } },
		});

		if (
			existingTeamMember?.status === "ACTIVE" &&
			!existingTeamMember.deletedAt
		) {
			throw new AppError(409, "User is already a member of this team");
		}

		return existingTeamMember
			? transaction.teamMember.update({
					where: { id: existingTeamMember.id },
					data: { status: "ACTIVE", role: "MEMBER", deletedAt: null },
				})
			: transaction.teamMember.create({
					data: { teamId, userId: payload.userId },
				});
	});
};

const removeTeamMember = async (
	teamId: string,
	userId: string,
	ownerId: string,
) => {
	return prisma.$transaction(async (transaction) => {
		const team = await transaction.team.findFirst({
			where: {
				id: teamId,
				status: "ACTIVE",
				deletedAt: null,
				organization: { ownerId, status: "ACTIVE", deletedAt: null },
			},
			select: { id: true },
		});

		if (!team) {
			throw new AppError(404, "Active team not found");
		}

		const teamMember = await transaction.teamMember.findFirst({
			where: { teamId, userId, status: "ACTIVE", deletedAt: null },
		});

		if (!teamMember) {
			throw new AppError(404, "Active team membership not found");
		}

		if (teamMember.role === "LEADER") {
			await transaction.team.update({
				where: { id: teamId },
				data: { leaderId: null },
			});
		}

		return transaction.teamMember.update({
			where: { id: teamMember.id },
			data: { status: "REMOVED", deletedAt: new Date(), role: "MEMBER" },
		});
	});
};

const assignTeamLeader = async (
	teamId: string,
	ownerId: string,
	payload: IAssignTeamLeaderPayload,
) => {
	return prisma.$transaction(async (transaction) => {
		const team = await transaction.team.findFirst({
			where: {
				id: teamId,
				status: "ACTIVE",
				deletedAt: null,
				organization: { ownerId, status: "ACTIVE", deletedAt: null },
			},
			select: { id: true, organizationId: true },
		});

		if (!team) {
			throw new AppError(404, "Active team not found");
		}

		const teamMember = await transaction.teamMember.findFirst({
			where: {
				teamId,
				userId: payload.userId,
				status: "ACTIVE",
				deletedAt: null,
			},
		});

		const organizationMember = await transaction.organizationMember.findFirst({
			where: {
				organizationId: team.organizationId,
				userId: payload.userId,
				status: "ACTIVE",
				deletedAt: null,
			},
		});

		if (!teamMember || !organizationMember) {
			throw new AppError(
				409,
				"Team leader must be an active member of the organization and team",
			);
		}

		await transaction.teamMember.updateMany({
			where: { teamId, status: "ACTIVE", deletedAt: null },
			data: { role: "MEMBER" },
		});

		await transaction.teamMember.update({
			where: { id: teamMember.id },
			data: { role: "LEADER" },
		});

		return transaction.team.update({
			where: { id: teamId },
			data: { leaderId: payload.userId },
		});
	});
};

const getOrganization = async (organizationId: string, userId: string) => {
	const organization = await prisma.organization.findFirst({
		where: {
			id: organizationId,
			deletedAt: null,
			members: {
				some: {
					userId,
					status: MemberStatus.ACTIVE,
					deletedAt: null,
				},
			},
		},
		include: {
			members: {
				where: { deletedAt: null, status: MemberStatus.ACTIVE },
				include: { user: { omit: { password: true } } },
			},
		},
	});
	if (!organization) {
		throw new AppError(404, "Organization not found");
	}
	return organization;
};

const listOrganizationMembers = async (
	organizationId: string,
	userId: string,
	page = 1,
	limit = 20,
	search?: string,
) => {
	const ownerMembership = await prisma.organizationMember.findFirst({
		where: {
			organizationId,
			userId,
			status: MemberStatus.ACTIVE,
			deletedAt: null,
			role: { in: [Role.ORG_OWNER, Role.ADMIN] },
		},
	});
	if (!ownerMembership) {
		throw new AppError(403, "Only organization admins can list members");
	}

	const where = {
		organizationId,
		deletedAt: null,
		...(search
			? {
					user: {
						OR: [
							{ name: { contains: search, mode: "insensitive" as const } },
							{ email: { contains: search, mode: "insensitive" as const } },
						],
					},
				}
			: {}),
	};
	const [members, total] = await prisma.$transaction([
		prisma.organizationMember.findMany({
			where,
			include: { user: { omit: { password: true } } },
			skip: (page - 1) * limit,
			take: limit,
			orderBy: { createdAt: "desc" },
		}),
		prisma.organizationMember.count({ where }),
	]);
	return { members, total, page, limit };
};

const changeOrganizationMemberRole = async (
	organizationId: string,
	ownerId: string,
	memberId: string,
	role: Role,
) => {
	await prisma.organization.findFirstOrThrow({
		where: { id: organizationId, ownerId, deletedAt: null },
	});
	const member = await prisma.organizationMember.findFirst({
		where: { id: memberId, organizationId, deletedAt: null },
	});
	if (!member) {
		throw new AppError(404, "Organization member not found");
	}
	return prisma.organizationMember.update({
		where: { id: memberId },
		data: { role },
	});
};

const removeOrganizationMember = async (
	organizationId: string,
	ownerId: string,
	memberId: string,
) => {
	await prisma.organization.findFirstOrThrow({
		where: { id: organizationId, ownerId, deletedAt: null },
	});
	const member = await prisma.organizationMember.findFirst({
		where: { id: memberId, organizationId, deletedAt: null },
	});
	if (!member) {
		throw new AppError(404, "Organization member not found");
	}
	return prisma.organizationMember.update({
		where: { id: memberId },
		data: { status: MemberStatus.REMOVED, deletedAt: new Date() },
	});
};

const listTeams = async (
	organizationId: string,
	userId: string,
	page = 1,
	limit = 20,
) => {
	await prisma.organizationMember.findFirstOrThrow({
		where: {
			organizationId,
			userId,
			status: MemberStatus.ACTIVE,
			deletedAt: null,
		},
	});
	const where = { organizationId, deletedAt: null };
	const [teams, total] = await prisma.$transaction([
		prisma.team.findMany({
			where,
			skip: (page - 1) * limit,
			take: limit,
			orderBy: { createdAt: "desc" },
		}),
		prisma.team.count({ where }),
	]);
	return { teams, total, page, limit };
};

const getTeam = async (teamId: string, userId: string) => {
	const team = await prisma.team.findFirst({
		where: { id: teamId, deletedAt: null },
		include: {
			members: {
				where: { status: "ACTIVE", deletedAt: null },
				include: { user: { omit: { password: true } } },
			},
			projects: true,
		},
	});
	if (!team) {
		throw new AppError(404, "Team not found");
	}
	await prisma.organizationMember.findFirstOrThrow({
		where: {
			organizationId: team.organizationId,
			userId,
			status: MemberStatus.ACTIVE,
			deletedAt: null,
		},
	});
	return team;
};

const updateTeam = async (
	teamId: string,
	userId: string,
	payload: { name?: string; description?: string },
) => {
	const team = await prisma.team.findFirst({
		where: { id: teamId, deletedAt: null },
	});
	if (!team) {
		throw new AppError(404, "Team not found");
	}
	await prisma.organizationMember.findFirstOrThrow({
		where: {
			organizationId: team.organizationId,
			userId,
			status: MemberStatus.ACTIVE,
			deletedAt: null,
		},
	});
	return prisma.team.update({ where: { id: teamId }, data: payload });
};

const getDashboardStats = async (organizationId: string, ownerId: string) => {
	await prisma.organization.findFirstOrThrow({
		where: { id: organizationId, ownerId, deletedAt: null },
	});
	const [projects, tasks, members, teams] = await prisma.$transaction([
		prisma.project.count({ where: { organizationId, deletedAt: null } }),
		prisma.task.count({ where: { organizationId, deletedAt: null } }),
		prisma.organizationMember.count({
			where: { organizationId, status: MemberStatus.ACTIVE, deletedAt: null },
		}),
		prisma.team.count({ where: { organizationId, deletedAt: null } }),
	]);
	return { projectCount: projects, taskCount: tasks, memberCount: members, teamCount: teams };
};

const getAuditLogs = async (
	organizationId: string,
	ownerId: string,
	page = 1,
	limit = 20,
) => {
	await prisma.organization.findFirstOrThrow({
		where: { id: organizationId, ownerId, deletedAt: null },
	});
	const where = { organizationId };
	const [logs, total] = await prisma.$transaction([
		prisma.auditLog.findMany({
			where,
			skip: (page - 1) * limit,
			take: limit,
			orderBy: { createdAt: "desc" },
		}),
		prisma.auditLog.count({ where }),
	]);
	return { logs, total, page, limit };
};

export const organizationService = {
	createOrganization,
	listPublicOrganizations,
	hireOrganizationMember,
	acceptOrganizationInvitation,
	updateOrganization,
	uploadOrganizationLogo,
	deactivateOrganization,
	createTeam,
	deleteTeam,
	addTeamMember,
	removeTeamMember,
	assignTeamLeader,
	getOrganization,
	listOrganizationMembers,
	changeOrganizationMemberRole,
	removeOrganizationMember,
	listTeams,
	getTeam,
	updateTeam,
	getDashboardStats,
	getAuditLogs,
};

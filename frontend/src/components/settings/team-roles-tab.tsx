"use client";

import { useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { Lock, ShieldCheck, Trash2, Users } from "lucide-react";
import { toast } from "sonner";

import { formatRoleLabel } from "@/components/dashboard/dashboard-utils";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ErrorState } from "@/components/shared/error-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  hasWorkspacePermission,
  useTeamMembers,
  type WorkspaceState,
} from "@/hooks/use-workspace";
import { ApiError, apiClient } from "@/lib/api";
import { MEMBER_ROLES, type TeamMember } from "@/lib/schemas";

const PERMISSION_MATRIX_ROWS = [
  {
    resource: "candidates",
    label: "Candidates",
    owner: "Full (Read, Write, Delete)",
    admin: "Full (Read, Write, Delete)",
    recruiter: "Full (Read, Write, Delete)",
    hiringManager: "Read & Write",
    viewer: "Read-only",
  },
  {
    resource: "jobs",
    label: "Jobs",
    owner: "Full (Read, Write, Delete)",
    admin: "Full (Read, Write, Delete)",
    recruiter: "Read & Write",
    hiringManager: "Read-only",
    viewer: "Read-only",
  },
  {
    resource: "settings",
    label: "Settings",
    owner: "Full (+ Billing & Ownership)",
    admin: "Read & Write Org/Team",
    recruiter: "Read-only (+ Own Profile)",
    hiringManager: "Read-only (+ Own Profile)",
    viewer: "Read-only (+ Own Profile)",
  },
  {
    resource: "approvals",
    label: "Approvals",
    owner: "Read, Review & Execute",
    admin: "Read, Review & Execute",
    recruiter: "Read & Propose/Review",
    hiringManager: "Read & Review",
    viewer: "Read-only",
  },
  {
    resource: "evaluations",
    label: "Evaluations",
    owner: "Full (Read & Write)",
    admin: "Full (Read & Write)",
    recruiter: "Read-only",
    hiringManager: "Read-only",
    viewer: "Read-only",
  },
] as const;

export function TeamRolesTab({ workspace }: { workspace: WorkspaceState }) {
  const queryClient = useQueryClient();
  const profile = workspace.profile;
  const canQueryTeam =
    workspace.configured &&
    Boolean(workspace.session?.access_token) &&
    Boolean(profile);

  const teamQuery = useTeamMembers(canQueryTeam, {
    accessToken: workspace.session?.access_token,
    userId: workspace.user?.id,
    organizationId: profile?.organization_id,
  });

  const canManageTeam = hasWorkspacePermission(profile, "team", "write");
  const canManageOwners = hasWorkspacePermission(
    profile,
    "team",
    "manage_owners"
  );

  const [pendingRoleChange, setPendingRoleChange] = useState<{
    member: TeamMember;
    nextRole: string;
  } | null>(null);
  const [pendingRemoval, setPendingRemoval] = useState<TeamMember | null>(null);
  const [isMutating, setIsMutating] = useState(false);

  const members = teamQuery.data?.members ?? [];
  const activeOwnerCount = members.filter(
    (m) => m.role === "owner" && m.status === "active"
  ).length;

  async function confirmRoleChange() {
    if (!pendingRoleChange || !workspace.session?.access_token) return;
    setIsMutating(true);
    try {
      await apiClient.updateTeamMember(
        pendingRoleChange.member.id,
        { role: pendingRoleChange.nextRole },
        workspace.session.access_token
      );
      await queryClient.invalidateQueries({ queryKey: ["settings", "team"] });
      await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
      toast.success(
        `Updated ${pendingRoleChange.member.full_name || pendingRoleChange.member.email || "member"} role to ${formatRoleLabel(pendingRoleChange.nextRole)}`
      );
      setPendingRoleChange(null);
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Failed to update team member role"
      );
    } finally {
      setIsMutating(false);
    }
  }

  async function confirmMemberRemoval() {
    if (!pendingRemoval || !workspace.session?.access_token) return;
    setIsMutating(true);
    try {
      await apiClient.removeTeamMember(
        pendingRemoval.id,
        workspace.session.access_token
      );
      await queryClient.invalidateQueries({ queryKey: ["settings", "team"] });
      toast.success(
        `Removed ${pendingRemoval.full_name || pendingRemoval.email || "member"} from organization`
      );
      setPendingRemoval(null);
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Failed to remove team member"
      );
    } finally {
      setIsMutating(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="border-b border-border">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">
                Organization Team Members
              </CardTitle>
              <CardDescription>
                Active and invited members scoped to your organization
              </CardDescription>
            </div>
            <Badge variant="secondary">
              <Users className="size-3" aria-hidden="true" />
              {teamQuery.data?.total ?? 0} members
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {!workspace.configured || !workspace.user ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Sign in to view organization team members and roles.
              </p>
              <Button asChild size="sm" variant="accent">
                <Link href="/login">Sign in</Link>
              </Button>
            </div>
          ) : workspace.needsOnboarding || !profile ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Complete organization onboarding to manage your team.
              </p>
              <Button asChild size="sm" variant="accent">
                <Link href="/onboarding">Complete onboarding</Link>
              </Button>
            </div>
          ) : teamQuery.isLoading ? (
            <LoadingSkeleton variant="card" />
          ) : teamQuery.isError ? (
            <ErrorState
              title="Failed to load organization team"
              message={teamQuery.error.message}
              code={teamQuery.error.code}
              requestId={teamQuery.error.requestId}
              onRetry={() => {
                void teamQuery.refetch();
              }}
              isRetrying={teamQuery.isFetching}
            />
          ) : (
            <>
              {!canManageTeam ? (
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-foreground"
                >
                  <Lock
                    className="mt-0.5 size-4 shrink-0 text-amber-600"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold">Read-only team directory</p>
                    <p className="mt-0.5 text-muted-foreground">
                      Role assignments and member removals require Owner or Admin permissions.
                    </p>
                  </div>
                </div>
              ) : null}

              {members.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border bg-background p-6 text-center text-sm text-muted-foreground">
                  No organization members found.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Member</TableHead>
                      <TableHead>Org Title</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Access Role</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {members.map((member) => {
                      const isSelf = member.user_id === profile.user_id;
                      const isLastOwner =
                        member.role === "owner" &&
                        member.status === "active" &&
                        activeOwnerCount <= 1;
                      const targetIsOwner = member.role === "owner";
                      const canEditThisMember =
                        canManageTeam &&
                        !isLastOwner &&
                        (!targetIsOwner || canManageOwners);
                      const canRemoveThisMember =
                        canManageTeam &&
                        !isSelf &&
                        !isLastOwner &&
                        (!targetIsOwner || canManageOwners);

                      return (
                        <TableRow key={member.id}>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <div>
                                <p className="font-medium text-foreground">
                                  {member.full_name || "Unnamed User"}
                                  {isSelf ? (
                                    <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                                      (you)
                                    </span>
                                  ) : null}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {member.email || member.user_id}
                                </p>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {member.role_in_organization || "—"}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                member.status === "active"
                                  ? "teal"
                                  : "secondary"
                              }
                              className="capitalize"
                            >
                              {member.status}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {canEditThisMember ? (
                              <Select
                                value={member.role}
                                onValueChange={(nextRole) => {
                                  if (nextRole !== member.role) {
                                    setPendingRoleChange({ member, nextRole });
                                  }
                                }}
                              >
                                <SelectTrigger
                                  size="sm"
                                  className="w-40"
                                  aria-label={`Change role for ${member.full_name || member.email || "member"}`}
                                >
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {MEMBER_ROLES.map((roleOption) => {
                                    const disabledOwnerOption =
                                      roleOption === "owner" &&
                                      !canManageOwners;
                                    return (
                                      <SelectItem
                                        key={roleOption}
                                        value={roleOption}
                                        disabled={disabledOwnerOption}
                                      >
                                        {formatRoleLabel(roleOption)}
                                      </SelectItem>
                                    );
                                  })}
                                </SelectContent>
                              </Select>
                            ) : (
                              <Badge variant="outline">
                                {formatRoleLabel(member.role)}
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={!canRemoveThisMember}
                              onClick={() => setPendingRemoval(member)}
                              aria-label={`Remove ${member.full_name || member.email || "member"}`}
                              className="text-red-600 hover:bg-red-50 hover:text-red-700 disabled:text-muted-foreground"
                            >
                              <Trash2 className="size-4" aria-hidden="true" />
                              Remove
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b border-border">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">
                Role Permission Matrix
              </CardTitle>
              <CardDescription>
                Enforced identically across FastAPI route guards and PostgreSQL Row Level Security
              </CardDescription>
            </div>
            <Badge variant="accent">
              <ShieldCheck className="size-3" aria-hidden="true" />
              RBAC + RLS
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Module</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead>Admin</TableHead>
                <TableHead>Recruiter</TableHead>
                <TableHead>Hiring Manager</TableHead>
                <TableHead>Viewer</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {PERMISSION_MATRIX_ROWS.map((row) => (
                <TableRow key={row.resource}>
                  <TableCell className="font-medium text-foreground">
                    {row.label}
                  </TableCell>
                  <TableCell className="text-xs text-foreground">
                    {row.owner}
                  </TableCell>
                  <TableCell className="text-xs text-foreground">
                    {row.admin}
                  </TableCell>
                  <TableCell className="text-xs text-foreground">
                    {row.recruiter}
                  </TableCell>
                  <TableCell className="text-xs text-foreground">
                    {row.hiringManager}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {row.viewer}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={Boolean(pendingRoleChange)}
        onOpenChange={(open) => {
          if (!open) setPendingRoleChange(null);
        }}
        title="Change team member role?"
        description={
          pendingRoleChange
            ? `Update ${pendingRoleChange.member.full_name || pendingRoleChange.member.email || "this member"} from ${formatRoleLabel(pendingRoleChange.member.role)} to ${formatRoleLabel(pendingRoleChange.nextRole)}? Permissions take effect immediately across the API and database.`
            : ""
        }
        confirmLabel="Update role"
        isConfirming={isMutating}
        onConfirm={confirmRoleChange}
      />

      <ConfirmDialog
        open={Boolean(pendingRemoval)}
        onOpenChange={(open) => {
          if (!open) setPendingRemoval(null);
        }}
        title="Remove team member?"
        description={
          pendingRemoval
            ? `Remove ${pendingRemoval.full_name || pendingRemoval.email || "this member"} from the organization? They will immediately lose access to all tenant data.`
            : ""
        }
        confirmLabel="Remove member"
        destructive
        isConfirming={isMutating}
        onConfirm={confirmMemberRemoval}
      />
    </div>
  );
}

"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Loader2, Search, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { AdminShell } from "@/components/admin/admin-shell";
import { MobileCardList } from "@/components/shared/mobile-card-list";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useWorkspace } from "@/hooks/use-workspace";
import {
  adminQueryKeys,
  getAdminUserDetail,
  listAdminUsers,
  updateAdminUserRole,
  updateAdminUserStatus,
} from "@/lib/admin-api";
import {
  WORKSPACE_ROLES,
  type AdminUserItem,
  type WorkspaceRole,
} from "@/lib/admin-types";
import { ApiError } from "@/lib/api";
import { formatDateInTimezone } from "@/lib/approvals-api";

export default function AdminUsersPage() {
  const workspace = useWorkspace();
  const queryClient = useQueryClient();
  const accessToken = workspace.session?.access_token;
  const currentUserId = workspace.user?.id;
  const isSuperAdmin = Boolean(
    workspace.user && workspace.profile?.is_super_admin === true
  );

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [superFilter, setSuperFilter] = useState("all");

  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  const [confirmUser, setConfirmUser] = useState<AdminUserItem | null>(null);
  const [confirmNextStatus, setConfirmNextStatus] = useState<
    "active" | "suspended"
  >("suspended");
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [confirmRoleChange, setConfirmRoleChange] = useState<{
    userId: string;
    userLabel: string;
    organizationId: string;
    organizationName: string;
    currentRole: string;
    nextRole: WorkspaceRole;
  } | null>(null);
  const [updatingRole, setUpdatingRole] = useState(false);

  const usersQuery = useQuery({
    queryKey: adminQueryKeys.users({
      page,
      search,
      status: statusFilter,
      isSuperAdmin: superFilter,
    }),
    queryFn: ({ signal }) =>
      listAdminUsers(
        {
          page,
          pageSize: 20,
          search,
          accountStatus: statusFilter,
          isSuperAdmin:
            superFilter === "all" ? undefined : superFilter === "true",
        },
        { accessToken, signal }
      ),
    enabled: isSuperAdmin && Boolean(accessToken),
    staleTime: 15_000,
  });

  const detailQuery = useQuery({
    queryKey: adminQueryKeys.userDetail(selectedUserId ?? "none"),
    queryFn: ({ signal }) =>
      getAdminUserDetail(selectedUserId!, { accessToken, signal }),
    enabled: isSuperAdmin && detailOpen && Boolean(selectedUserId),
  });

  const invalidateUsers = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    void queryClient.invalidateQueries({ queryKey: adminQueryKeys.overview() });
    if (selectedUserId) {
      void queryClient.invalidateQueries({
        queryKey: adminQueryKeys.userDetail(selectedUserId),
      });
    }
  };

  const handleConfirmStatus = async () => {
    if (!confirmUser) return;
    setUpdatingStatus(true);
    try {
      await updateAdminUserStatus(
        confirmUser.id,
        confirmNextStatus,
        undefined,
        { accessToken }
      );
      toast.success(
        `User ${confirmNextStatus === "suspended" ? "suspended" : "reactivated"}`
      );
      setConfirmUser(null);
      invalidateUsers();
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Unable to update user status"
      );
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleConfirmRoleChange = async () => {
    if (!confirmRoleChange) return;
    setUpdatingRole(true);
    try {
      await updateAdminUserRole(
        confirmRoleChange.userId,
        {
          organization_id: confirmRoleChange.organizationId,
          role: confirmRoleChange.nextRole,
        },
        { accessToken }
      );
      toast.success(
        `Role updated to ${confirmRoleChange.nextRole.replace("_", " ")}`
      );
      setConfirmRoleChange(null);
      invalidateUsers();
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Unable to update user role"
      );
    } finally {
      setUpdatingRole(false);
    }
  };

  const users = usersQuery.data?.items ?? [];
  const total = usersQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 20));
  const detail = detailQuery.data;
  const hasFilters =
    Boolean(search.trim()) || statusFilter !== "all" || superFilter !== "all";

  return (
    <AdminShell
      title="Users"
      description="Inspect accounts, manage organization roles, and suspend or reactivate users"
    >
      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative w-full sm:w-auto sm:min-w-[200px] sm:flex-1 sm:max-w-xs">
          <label htmlFor="admin-users-search" className="sr-only">
            Search users by email or name
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="admin-users-search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search email or name"
            className="bg-card pl-9 text-sm"
          />
        </div>

        <div className="w-full sm:w-[152px]">
          <label htmlFor="admin-users-status" className="sr-only">
            Filter by account status
          </label>
          <Select
            value={statusFilter}
            onValueChange={(val) => {
              setStatusFilter(val);
              setPage(1);
            }}
          >
            <SelectTrigger
              id="admin-users-status"
              className="w-full bg-card text-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="suspended">Suspended</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="w-full sm:w-[160px]">
          <label htmlFor="admin-users-role" className="sr-only">
            Filter by platform role
          </label>
          <Select
            value={superFilter}
            onValueChange={(val) => {
              setSuperFilter(val);
              setPage(1);
            }}
          >
            <SelectTrigger
              id="admin-users-role"
              className="w-full bg-card text-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All accounts</SelectItem>
              <SelectItem value="true">Super Admins</SelectItem>
              <SelectItem value="false">Standard users</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {hasFilters ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch("");
              setStatusFilter("all");
              setSuperFilter("all");
              setPage(1);
            }}
            className="h-10 text-xs text-muted-foreground sm:h-9"
          >
            Clear filters
          </Button>
        ) : null}
      </div>

      {usersQuery.isLoading ? (
        <Skeleton className="h-72 rounded-xl" />
      ) : usersQuery.isError ? (
        <div
          role="alert"
          className="rounded-xl border border-hp-error/30 bg-hp-error-soft p-5 text-sm text-hp-error-text"
        >
          <p className="font-medium">Unable to load users</p>
          <p className="mt-1 text-xs">
            {usersQuery.error instanceof ApiError
              ? usersQuery.error.message
              : "Please try again"}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void usersQuery.refetch()}
            className="mt-3"
          >
            Retry
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="md:hidden">
            <MobileCardList
              items={users}
              keyExtractor={(user) => user.id}
              emptyMessage="No users match the current filters"
              renderItem={(user) => {
                const isSelf = user.id === currentUserId;
                const nextStatus =
                  user.account_status === "active" ? "suspended" : "active";
                return (
                  <div className="space-y-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">
                          {user.full_name ?? "Unnamed user"}
                        </p>
                        <p className="truncate font-mono text-xs text-muted-foreground">
                          {user.email ?? user.id.slice(0, 8)}
                        </p>
                      </div>
                      <Badge
                        variant={
                          user.account_status === "suspended"
                            ? "destructive"
                            : "teal"
                        }
                      >
                        {user.account_status}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                      {user.is_super_admin ? (
                        <Badge variant="teal" className="gap-1">
                          <ShieldCheck className="size-3" aria-hidden="true" />
                          Super Admin
                        </Badge>
                      ) : null}
                      <span className="tabular-nums">
                        Orgs: {user.organization_count || user.memberships.length}
                      </span>
                      <span>
                        {formatDateInTimezone(user.created_at, "UTC")}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSelectedUserId(user.id);
                          setDetailOpen(true);
                        }}
                        className="h-10 flex-1 text-xs"
                      >
                        <Eye className="size-3.5" aria-hidden="true" />
                        View
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isSelf && nextStatus === "suspended"}
                        title={
                          isSelf && nextStatus === "suspended"
                            ? "You cannot suspend your own account"
                            : undefined
                        }
                        onClick={() => {
                          setConfirmUser(user);
                          setConfirmNextStatus(nextStatus);
                        }}
                        className={
                          nextStatus === "suspended"
                            ? "h-10 flex-1 border-hp-error/30 text-xs text-hp-error-text hover:bg-hp-error-soft"
                            : "h-10 flex-1 border-hp-teal/30 text-xs text-hp-teal-text hover:bg-hp-teal-soft"
                        }
                      >
                        {nextStatus === "suspended" ? "Suspend" : "Activate"}
                      </Button>
                    </div>
                  </div>
                );
              }}
            />
          </div>

          <div className="hidden overflow-x-auto rounded-xl border border-border bg-card md:block">
            <Table>
              <TableHeader>
                <TableRow className="bg-background">
                  <TableHead>User</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Organizations</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="py-10 text-center text-xs text-muted-foreground"
                    >
                      No users match the current filters
                    </TableCell>
                  </TableRow>
                ) : (
                  users.map((user) => {
                    const isSelf = user.id === currentUserId;
                    const nextStatus =
                      user.account_status === "active" ? "suspended" : "active";
                    return (
                      <TableRow key={user.id}>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <div className="min-w-0">
                              <p className="truncate font-medium text-foreground">
                                {user.full_name ?? "Unnamed user"}
                              </p>
                              <p className="truncate font-mono text-xs text-muted-foreground">
                                {user.email ?? user.id.slice(0, 8)}
                              </p>
                            </div>
                            {user.is_super_admin ? (
                              <Badge variant="teal" className="gap-1">
                                <ShieldCheck className="size-3" aria-hidden="true" />
                                Super Admin
                              </Badge>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              user.account_status === "suspended"
                                ? "destructive"
                                : "teal"
                            }
                          >
                            {user.account_status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground tabular-nums">
                          {user.organization_count || user.memberships.length}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {formatDateInTimezone(user.created_at, "UTC")}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setSelectedUserId(user.id);
                                setDetailOpen(true);
                              }}
                              className="h-8 text-xs"
                            >
                              <Eye className="size-3.5" aria-hidden="true" />
                              View
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isSelf && nextStatus === "suspended"}
                              title={
                                isSelf && nextStatus === "suspended"
                                  ? "You cannot suspend your own account"
                                  : undefined
                              }
                              onClick={() => {
                                setConfirmUser(user);
                                setConfirmNextStatus(nextStatus);
                              }}
                              className={
                                nextStatus === "suspended"
                                  ? "h-8 border-hp-error/30 text-xs text-hp-error-text hover:bg-hp-error-soft"
                                  : "h-8 border-hp-teal/30 text-xs text-hp-teal-text hover:bg-hp-teal-soft"
                              }
                            >
                              {nextStatus === "suspended"
                                ? "Suspend"
                                : "Activate"}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>

          <nav
            aria-label="Users pagination"
            className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"
          >
            <span className="tabular-nums">
              {total} total {total === 1 ? "user" : "users"} · Page {page} of{" "}
              {totalPages}
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-10 text-xs md:h-8"
              >
                Previous
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-10 text-xs md:h-8"
              >
                Next
              </Button>
            </div>
          </nav>
        </div>
      )}

      <Sheet open={detailOpen} onOpenChange={setDetailOpen}>
        <SheetContent side="right" className="flex w-full flex-col p-0 sm:max-w-lg">
          <SheetHeader className="border-b border-border px-5 py-4">
            <SheetTitle className="text-base">
              {detail?.full_name ?? "User details"}
            </SheetTitle>
            <SheetDescription>
              {detail?.email ?? "Manage workspace roles and inspect audit trail."}
            </SheetDescription>
          </SheetHeader>

          <ScrollArea className="min-h-0 flex-1">
            {detailQuery.isLoading ? (
              <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
                Loading user details...
              </div>
            ) : detail ? (
              <div className="space-y-5 p-5">
                <dl className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-background p-3.5 text-xs">
                  <div>
                    <dt className="text-muted-foreground">Account status</dt>
                    <dd className="mt-0.5 font-medium capitalize text-foreground">
                      {detail.account_status}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Platform privilege</dt>
                    <dd className="mt-0.5 font-medium text-foreground">
                      {detail.is_super_admin ? "Super Admin" : "Standard"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Created</dt>
                    <dd className="mt-0.5 text-foreground">
                      {formatDateInTimezone(detail.created_at, "UTC")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Last active</dt>
                    <dd className="mt-0.5 text-foreground">
                      {formatDateInTimezone(detail.last_active_at, "UTC")}
                    </dd>
                  </div>
                </dl>

                <div className="space-y-2">
                  <h2 className="text-xs font-semibold text-foreground">
                    Organization memberships
                  </h2>
                  {detail.memberships.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No organization memberships
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {detail.memberships.map((m) => {
                        const selectId = `role-select-${detail.id}-${m.organization_id}`;
                        const orgLabel = m.organization_name ?? m.organization_id;
                        return (
                          <li
                            key={m.organization_id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-3"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-xs font-medium text-foreground">
                                {orgLabel}
                              </p>
                              <p className="font-mono text-xs text-muted-foreground">
                                {m.organization_id.slice(0, 8)}
                              </p>
                            </div>
                            <div className="w-full sm:w-auto">
                              <label htmlFor={selectId} className="sr-only">
                                Role in {orgLabel}
                              </label>
                              <Select
                                value={m.role}
                                disabled={updatingRole}
                                onValueChange={(val) => {
                                  if (val === m.role) return;
                                  setConfirmRoleChange({
                                    userId: detail.id,
                                    userLabel:
                                      detail.email ??
                                      detail.full_name ??
                                      detail.id.slice(0, 8),
                                    organizationId: m.organization_id,
                                    organizationName: orgLabel,
                                    currentRole: m.role,
                                    nextRole: val as WorkspaceRole,
                                  });
                                }}
                              >
                                <SelectTrigger
                                  id={selectId}
                                  size="sm"
                                  className="h-9 w-full text-xs sm:h-8 sm:w-[148px]"
                                >
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {WORKSPACE_ROLES.map((role) => (
                                    <SelectItem key={role} value={role}>
                                      {role.replace("_", " ")}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                <div className="space-y-2">
                  <h2 className="text-xs font-semibold text-foreground">
                    Recent audit events
                  </h2>
                  {detail.recent_audit.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No audit events recorded for this user.
                    </p>
                  ) : (
                    <ul className="divide-y divide-border rounded-lg border border-border bg-card px-3">
                      {detail.recent_audit.map((entry) => (
                        <li key={entry.id} className="py-2 text-xs">
                          <p className="break-all font-medium text-foreground">
                            {entry.action}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {entry.outcome} ·{" "}
                            {formatDateInTimezone(entry.created_at, "UTC")}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : null}
          </ScrollArea>
        </SheetContent>
      </Sheet>

      <AlertDialog
        open={Boolean(confirmUser)}
        onOpenChange={(open) => {
          if (!open && !updatingStatus) setConfirmUser(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmNextStatus === "suspended"
                ? "Suspend user account?"
                : "Activate user account?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmUser?.email ?? confirmUser?.full_name ?? "This user"} will{" "}
              {confirmNextStatus === "suspended"
                ? "be blocked from accessing HirePilot AI until reactivated."
                : "regain access to their assigned organizations."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={updatingStatus}>
              Cancel
            </AlertDialogCancel>
            <Button
              type="button"
              variant={
                confirmNextStatus === "suspended" ? "destructive" : "accent"
              }
              disabled={updatingStatus}
              onClick={() => void handleConfirmStatus()}
            >
              {updatingStatus ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : null}
              {confirmNextStatus === "suspended" ? "Suspend user" : "Activate user"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={Boolean(confirmRoleChange)}
        onOpenChange={(open) => {
          if (!open && !updatingRole) setConfirmRoleChange(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Change organization role?</AlertDialogTitle>
            <AlertDialogDescription>
              Update {confirmRoleChange?.userLabel} in{" "}
              {confirmRoleChange?.organizationName} from{" "}
              {confirmRoleChange?.currentRole.replace("_", " ")} to{" "}
              {confirmRoleChange?.nextRole.replace("_", " ")}. This change is
              recorded in the platform audit log.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={updatingRole}>Cancel</AlertDialogCancel>
            <Button
              type="button"
              variant="accent"
              disabled={updatingRole}
              onClick={() => void handleConfirmRoleChange()}
            >
              {updatingRole ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : null}
              Confirm role change
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminShell>
  );
}

import React, { useEffect, useState } from "react";
import Header from "../components/Header";
import Sidebar from "../components/Sidebar";
import { customerApi } from "../api/axios";
import {
  Search,
  X,
  User,
  Shield,
  Save,
  Phone,
  Mail,
  Users,
  Trash2,
  UserCheck,
} from "lucide-react";

const ADMIN_ROLES = [1];

export default function Settings() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [search, setSearch] = useState("");
  // Task 2: All / Employees / Customers; FE-3: include inactive users (Admin)
  const [userType, setUserType] = useState<"all" | "employee" | "customer">("all");
  const [showInactive, setShowInactive] = useState(false);
  const [activating, setActivating] = useState(false);
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [roles, setRoles] = useState<any[]>([]);
  const [loadingRoles, setLoadingRoles] = useState(false);
  const [mode, setMode] = useState<"edit" | "create">("edit");
  const [managers, setManagers] = useState<any[]>([]);
  const [loadingManagers, setLoadingManagers] = useState(false);

  // ======================================================
  // LOAD CURRENT USER
  // ======================================================
  useEffect(() => {
    (async () => {
      try {
        const raw = localStorage.getItem("user");
        if (!raw) return;
        const parsed = JSON.parse(raw);
        const res = await customerApi.get(`/crm/users/${parsed.id}/`);
        setCurrentUser(res);
        setSelectedUser(res);
        console.log(res)
      } catch (err) {
        console.error(err);
      }
    })();
  }, []);

  const isAdmin =
    currentUser &&
    ADMIN_ROLES.includes(
      typeof currentUser.role === "object"
        ? currentUser.role?.id
        : currentUser.role
    );

  // ======================================================
  // LOAD ROLES
  // ======================================================
  useEffect(() => {
    if (!isAdmin) return;
    (async () => {
      try {
        setLoadingRoles(true);
        const res = await customerApi.get("/crm/roles/");
        setRoles(res.results || res.data || []);
      } finally {
        setLoadingRoles(false);
      }
    })();
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;

    (async () => {
      try {
        setLoadingManagers(true);

        // Fetch users who can act as managers
        const res = await customerApi.get("/crm/users/?page_size=500&staff=true");

        setManagers(res.results || []);
      } catch (err) {
        console.error("Failed to load managers", err);
        setManagers([]);
      } finally {
        setLoadingManagers(false);
      }
    })();
  }, [isAdmin]);

  // ======================================================
  // SEARCH USERS
  // ======================================================
  useEffect(() => {
    if (!search || !isAdmin) {
      setSearchResults([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const params = new URLSearchParams({ search, user_type: userType });
        if (showInactive) params.set("is_active", "all");
        const res = await customerApi.get(`/crm/users/?${params.toString()}`);
        if (!cancelled) setSearchResults(res.results || []);
      } catch { /* keep the previous results */ }
    })();
    return () => { cancelled = true; };
  }, [search, isAdmin, userType, showInactive]);

  const userLabel = (u: any) =>
    `${[u?.first_name, u?.last_name].filter(Boolean).join(" ") || "this user"}${u?.mobile ? ` (${u.mobile})` : ""}`;

  const handleDeactivate = async () => {
    if (!selectedUser?.id) return;
    if (!window.confirm(`Deactivate ${userLabel(selectedUser)}? They will be logged out and can't sign in until activated again.`)) return;
    setDeactivating(true);
    try {
      await customerApi.delete(`/crm/users/${selectedUser.id}/`);
      setSelectedUser((u: any) => (u ? { ...u, is_active: false } : u));
      alert("User deactivated");
    } catch (err: any) {
      console.error(err);
      // backend explains refusals (self, last Admin, not allowed)
      alert(err?.serverMessage || "Could not deactivate user");
    } finally {
      setDeactivating(false);
    }
  };

  const handleActivate = async () => {
    if (!selectedUser?.id) return;
    if (!window.confirm(`Activate ${userLabel(selectedUser)}? They will be able to sign in again.`)) return;
    setActivating(true);
    try {
      const res = await customerApi.post(`/crm/users/${selectedUser.id}/activate/`);
      setSelectedUser((u: any) => (u ? { ...u, ...(res && typeof res === "object" ? res : {}), is_active: true } : u));
      alert("User activated");
    } catch (err: any) {
      console.error(err);
      alert(err?.serverMessage || "Could not activate user");
    } finally {
      setActivating(false);
    }
  };

  const handleSave = async () => {
    if (!selectedUser) return;

    setSaving(true);
    try {
      if (mode === "create") {
        const res = await customerApi.post("/crm/users/", selectedUser);

        alert("User created successfully");
        setSelectedUser(res);
        setMode("edit"); // switch to edit after create
      } else {
        // Deactivate/Activate own is_active, so never send it with a profile save.
        // Non-Admins can't change role/parent/is_staff, so leave those out for them
        // (the backend ignores unchanged values, but this keeps saves safe).
        // mpin is only sent when the API returned it (self / Admin).
        const payload: Record<string, any> = { ...selectedUser };
        delete payload.is_active;
        if (!isAdmin) {
          delete payload.role;
          delete payload.parent;
          delete payload.is_staff;
          // Only an Admin can change a mobile number (the API returns 403 otherwise).
          delete payload.mobile;
        }
        await customerApi.patch(`/crm/users/${selectedUser.id}/`, payload);
        alert("Profile updated");
      }
    } catch (err: any) {
      console.error(err);
      alert(err?.serverMessage ? `Failed to save user: ${err.serverMessage}` : "Failed to save user");
    } finally {
      setSaving(false);
    }
  };


  return (
    <div className="flex h-screen bg-gray-50">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex-1 flex flex-col overflow-hidden">
        <Header onMenuToggle={() => setSidebarOpen(true)} title="Settings" />

        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          <h2 className="text-2xl font-bold mb-6 flex items-center gap-2">
            {/* <Users className="w-6 h-6" />  */}
            User Settings
          </h2>

          {/* ===================== USER SELECT ===================== */}
          {isAdmin && (
            <div className="bg-white rounded-xl border shadow-sm p-4 mb-6">

              {/* HEADER ROW */}
              <div className="flex items-center justify-between mb-4 gap-3">
                <h3 className="font-semibold flex items-center gap-2">
                  <Search className="w-5 h-5" />
                  Select User
                </h3>

                <button
                  onClick={() => {
                    setMode("create");
                    setSelectedUser({
                      first_name: "",
                      last_name: "",
                      mobile: "",
                      email: "",
                      gender: "Male",
                      age: null,
                      role: "",
                      mpin: "",
                      user_code: "",     // ✅ ADD
                      parent: null,      // ✅ ADD
                    });
                  }}
                  className="flex items-center gap-2 text-sm bg-primary text-white px-3 py-2 rounded-lg whitespace-nowrap"
                >
                  <Users className="w-4 h-4" />
                  Add User
                </button>
              </div>

              {/* USER TYPE + SHOW INACTIVE + SEARCH INPUT (stacked on phones) */}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <select
                  aria-label="User type"
                  value={userType}
                  onChange={(e) => setUserType(e.target.value as "all" | "employee" | "customer")}
                  className="h-10 w-full rounded-lg border bg-white px-3 text-sm sm:w-40"
                >
                  <option value="all">All</option>
                  <option value="employee">Employees</option>
                  <option value="customer">Customers</option>
                </select>

                <label className="inline-flex min-h-9 cursor-pointer select-none items-center gap-2 whitespace-nowrap text-sm text-gray-700 sm:order-last">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[#635bff]"
                    checked={showInactive}
                    onChange={(e) => setShowInactive(e.target.checked)}
                  />
                  Show inactive
                </label>

              <div className="relative min-w-0 flex-1">
                <Search className="absolute left-3 top-2.5 w-5 h-5 text-gray-400" />

                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by name or mobile"
                  className="w-full border rounded-lg pl-10 pr-10 py-2"
                />

                {search && (
                  <button
                    onClick={() => {
                      setSearch("");
                      setSearchResults([]);
                    }}
                    className="absolute right-3 top-2.5"
                  >
                    <X className="w-5 h-5 text-gray-400" />
                  </button>
                )}

                {/* DROPDOWN */}
                {searchResults.length > 0 && (
                  <div className="absolute mt-2 w-full bg-white border rounded-xl shadow-lg max-h-60 overflow-y-auto z-50">
                    {searchResults.map((u) => (
                      <div
                        key={u.id}
                        onClick={() => {
                          setSelectedUser(u);
                          setMode("edit");
                          setSearch("");
                          setSearchResults([]);
                        }}
                        className="px-4 py-3 hover:bg-gray-50 cursor-pointer"
                      >
                        <div className="flex min-w-0 items-center gap-2 font-medium">
                          <span className="truncate">{u.first_name} {u.last_name}</span>
                          {u.is_active === false && (
                            <span className="shrink-0 rounded-full border border-gray-300 bg-gray-100 px-1.5 text-[10px] font-semibold uppercase leading-4 text-gray-600">
                              Inactive
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-gray-500 flex justify-between">
                          <span>{u.mobile}</span>
                          <span>{u.role_name || ""}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              </div>
            </div>
          )}


          {/* ===================== PROFILE ===================== */}
          {selectedUser && (
            <div className="bg-white rounded-xl border shadow-sm p-4">
              <h3 className="font-semibold mb-4 flex flex-wrap items-center gap-2">
                <User className="w-5 h-5" />
                {mode === "create" ? "Add New User" : "Profile Details"}
                {mode === "edit" && selectedUser.is_active === false && (
                  <span className="rounded-full border border-gray-300 bg-gray-100 px-2 text-xs font-semibold leading-5 text-gray-600">
                    Inactive
                  </span>
                )}
              </h3>


              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  label="First Name"
                  value={selectedUser.first_name || ""}
                  onChange={(v) =>
                    setSelectedUser({ ...selectedUser, first_name: v })
                  }
                />

                <Input
                  label="Last Name"
                  value={selectedUser.last_name || ""}
                  onChange={(v) =>
                    setSelectedUser({ ...selectedUser, last_name: v })
                  }
                />

                <Input
                  label="Email"
                  icon={<Mail className="w-4 h-4" />}
                  value={selectedUser.email || ""}
                  onChange={(v) =>
                    setSelectedUser({ ...selectedUser, email: v })
                  }
                />

                <Input
                  label="Mobile"
                  icon={<Phone className="w-4 h-4" />}
                  value={selectedUser.mobile}
                  onChange={(v) =>
                    setSelectedUser({ ...selectedUser, mobile: v })
                  }
                  disabled={!isAdmin && mode === "edit"}
                  helper={!isAdmin && mode === "edit" ? "Only an Admin can change a mobile number" : undefined}
                />

                <div>
                  <label className="text-sm text-gray-600 mb-1 block">
                    Gender
                  </label>
                  <select
                    className="w-full border px-3 py-2 rounded-lg"
                    value={selectedUser.gender || ""}
                    onChange={(e) =>
                      setSelectedUser({
                        ...selectedUser,
                        gender: e.target.value,
                      })
                    }
                  >
                    <option>Male</option>
                    <option>Female</option>
                    <option>Other</option>
                  </select>
                </div>

                <Input
                  label="User Code"
                  value={selectedUser.user_code || ""}
                  onChange={(v) =>
                    setSelectedUser({ ...selectedUser, user_code: v })
                  }
                />

                {/* AGE ✅ RESTORED */}
                <div>
                  <label className="text-sm text-gray-600 mb-1 block">Age</label>
                  <input
                    type="number"
                    min={0}
                    className="w-full border px-3 py-2 rounded-lg"
                    value={selectedUser.age ?? ""}
                    onChange={(e) =>
                      setSelectedUser({
                        ...selectedUser,
                        age: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                  />
                </div>

                {/* MPIN */}
                <div>
                  <label className="text-sm text-gray-600 mb-1 block">MPIN</label>
                  <input
                    type="number"
                    min={0}
                    // After the security fix the API returns mpin only to the user
                    // themselves or an Admin; when it's absent, show it as hidden.
                    disabled={mode === "edit" && !("mpin" in selectedUser)}
                    placeholder={mode === "edit" && !("mpin" in selectedUser) ? "Hidden" : undefined}
                    className={`w-full border px-3 py-2 rounded-lg ${mode === "edit" && !("mpin" in selectedUser) ? "bg-gray-100" : ""}`}
                    value={selectedUser.mpin ?? ""}
                    onChange={(e) =>
                      setSelectedUser({
                        ...selectedUser,
                        mpin: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                  />
                </div>

                {/* MANAGER / PARENT */}
                <div>
                  <label className="text-sm text-gray-600 mb-1 block">
                    Manager (Parent User)
                  </label>

                  {isAdmin ? (
                    /* ================= ADMIN: EDITABLE ================= */
                    <select
                      className="w-full border px-3 py-2 rounded-lg"
                      value={selectedUser.parent ?? ""}
                      disabled={loadingManagers}
                      onChange={(e) =>
                        setSelectedUser({
                          ...selectedUser,
                          parent: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                    >
                      <option value="">— No Manager —</option>

                      {managers
                        .filter((u) => u.id !== selectedUser.id) // prevent self-parent
                        .map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.first_name} {u.last_name}
                            {` (${u.role_name})`}
                            {u.user_code ? ` ( ${u.user_code} )` : ""}
                          </option>
                        ))}
                    </select>
                  ) : (
                    /* ================= NON-ADMIN: READ ONLY ================= */
                    <input
                      disabled
                      className="w-full border px-3 py-2 rounded-lg bg-gray-100"
                      value={
                        selectedUser.parent_name ||
                        selectedUser.parent?.name ||
                        "—"
                      }
                    />
                  )}

                  <p className="text-xs text-gray-500 mt-1">
                    Reporting manager for this user
                  </p>
                </div>


                <div>
                  <label className="text-sm text-gray-600 mb-1 block">
                    Role
                  </label>
                  {isAdmin ? (
                    <select
                      className="w-full border px-3 py-2 rounded-lg"
                      value={selectedUser.role ?? ""}
                      disabled={loadingRoles}
                      onChange={(e) =>
                        setSelectedUser({
                          ...selectedUser,
                          role: Number(e.target.value),
                        })
                      }
                    >
                      <option value="">— Select Role —</option>
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      disabled
                      className="w-full border px-3 py-2 rounded-lg bg-gray-100"
                      value={selectedUser.role_name || "—"}
                    />
                  )}
                </div>
              </div>


              {/* SAVE */}
              <div className="mt-6 flex flex-wrap justify-end gap-2">
                {/* Deactivate: Admin, existing user, not yourself (backend also refuses self / last Admin) */}
                {isAdmin && mode === "edit" && selectedUser.id && selectedUser.id !== currentUser?.id &&
                  selectedUser.is_active !== false && (
                  <button
                    onClick={handleDeactivate}
                    disabled={deactivating}
                    className="flex items-center justify-center gap-2 bg-red-500 text-white px-6 py-2 rounded-lg disabled:opacity-60"
                  >
                    <Trash2 className="w-4 h-4" />
                    {deactivating ? "Deactivating..." : "Deactivate"}
                  </button>
                )}
                {isAdmin && mode === "edit" && selectedUser.id && selectedUser.is_active === false && (
                  <button
                    onClick={handleActivate}
                    disabled={activating}
                    className="flex items-center justify-center gap-2 bg-green-600 text-white px-6 py-2 rounded-lg disabled:opacity-60"
                  >
                    <UserCheck className="w-4 h-4" />
                    {activating ? "Activating..." : "Activate"}
                  </button>
                )}
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="flex items-center justify-center gap-2 bg-primary text-white px-6 py-2 rounded-lg"
                >
                  <Save className="w-4 h-4" />
                  {saving ? "Saving…" : "Save Changes"}
                </button>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

/* ===================== Small Input Helper ===================== */
function Input({
  label,
  value,
  onChange,
  disabled,
  icon,
  helper,
}: any) {
  return (
    <div>
      <label className="text-sm text-gray-600 mb-1 block">{label}</label>
      <div className="relative">
        {icon && <div className="absolute left-3 top-2.5 text-gray-400">{icon}</div>}
        <input
          disabled={disabled}
          className={`w-full border px-3 py-2 rounded-lg ${icon ? "pl-9" : ""
            } ${disabled ? "bg-gray-100" : ""}`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
      {helper && <p className="mt-1 text-xs text-gray-500 break-words">{helper}</p>}
    </div>
  );
}

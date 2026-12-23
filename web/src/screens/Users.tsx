// Settings > Users and User groups, for admins.

import { useEffect, useState } from "react";
import {
  addUser,
  atLeast,
  editUser,
  fetchUserGroups,
  fetchUsers,
  removeUser,
  removeUserGroup,
  ROLE_LABEL,
  saveUserGroup,
  type Role,
  type UserGroup,
  type UserView,
} from "../api";
import { Field, useSubmit } from "./Account";

const ROLE_HELP =
  "User plays: volume, mute and source. User+ also uses the mixer and links zones. " +
  "Admin also sets up places, speakers and the system, and manages users and User+. " +
  "Super admin also manages admins.";

/** The roles this user may hand out. */
function rolesFor(actor: Role): Role[] {
  return actor === "superadmin" ? ["user", "userplus", "admin", "superadmin"] : ["user", "userplus"];
}

function RoleSelect({
  label,
  value,
  roles,
  onChange,
  disabled,
}: {
  label: string;
  value: Role;
  roles: Role[];
  onChange: (role: Role) => void;
  disabled?: boolean;
}) {
  return (
    <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value as Role)} disabled={disabled}>
      {(roles.includes(value) ? roles : [...roles, value]).map((role) => (
        <option key={role} value={role}>
          {ROLE_LABEL[role]}
        </option>
      ))}
    </select>
  );
}

export function Users({ role, username }: { role: Role; username: string }) {
  const [users, setUsers] = useState<UserView[]>([]);
  const [groups, setGroups] = useState<UserGroup[]>([]);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [newRole, setNewRole] = useState<Role>("user");
  const [groupName, setGroupName] = useState("");
  const [groupRole, setGroupRole] = useState<Role>("user");
  const [deleting, setDeleting] = useState<string | null>(null);
  const [resetting, setResetting] = useState<string | null>(null);
  const [temporary, setTemporary] = useState("");
  const { error, busy, submit } = useSubmit();

  const roles = rolesFor(role);
  const groupRoles = roles.filter((item) => item !== "superadmin");
  const mayManage = (target: Role) => role === "superadmin" || !atLeast(target, "admin");

  async function load() {
    const [nextUsers, nextGroups] = await Promise.all([fetchUsers(), fetchUserGroups()]);
    setUsers(nextUsers);
    setGroups(nextGroups);
  }

  /** Runs a change and reads the lists again. */
  const change = (action: () => Promise<void>) =>
    submit(async () => {
      await action();
      await load();
    });

  useEffect(() => {
    void submit(load)();
    // Once on load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <section className="card settings-card">
        <header>
          <h2>Users</h2>
        </header>
        <p className="hint">{ROLE_HELP}</p>
        {error ? <p className="error" role="alert">{error}</p> : null}
        {users.map((user) => {
          const locked = busy || !mayManage(user.effectiveRole);
          return (
            <div className="user-row" key={user.name}>
              <div className="settings-row">
                <span>
                  <strong>{user.name}</strong>
                  {user.name === username ? " (you)" : ""}
                  {user.pending ? " · not signed in yet" : ""}
                  {user.effectiveRole !== user.role ? ` · ${ROLE_LABEL[user.effectiveRole]} by group` : ""}
                </span>
                <RoleSelect
                  label={`Role of ${user.name}`}
                  value={user.role}
                  roles={roles}
                  disabled={locked}
                  onChange={(next) => void change(() => editUser(user.name, { role: next }))()}
                />
              </div>
              {groups.length > 0 ? (
                <div className="user-groups">
                  {groups.map((group) => (
                    <label key={group.name}>
                      <input
                        type="checkbox"
                        checked={user.groups.includes(group.name)}
                        disabled={locked || !mayManage(group.role)}
                        onChange={(event) => {
                          const next = event.target.checked
                            ? [...user.groups, group.name]
                            : user.groups.filter((item) => item !== group.name);
                          void change(() => editUser(user.name, { groups: next }))();
                        }}
                      />
                      {group.name}
                    </label>
                  ))}
                </div>
              ) : null}
              {user.name === username || !mayManage(user.effectiveRole) ? null : resetting === user.name ? (
                <form
                  onSubmit={change(async () => {
                    await editUser(user.name, { password: temporary });
                    setResetting(null);
                    setTemporary("");
                  })}
                >
                  <Field label={`Temporary password for ${user.name}`} value={temporary} onChange={setTemporary} disabled={busy} />
                  <div className="modal-actions">
                    <button type="button" className="button" onClick={() => setResetting(null)}>Cancel</button>
                    <button type="submit" className="button primary" disabled={busy}>Reset password</button>
                  </div>
                </form>
              ) : (
                <div className="user-actions">
                  <button type="button" className="button" onClick={() => setResetting(user.name)} disabled={busy}>
                    Reset password
                  </button>
                  <button
                    type="button"
                    className="button danger"
                    disabled={busy}
                    onClick={() => {
                      if (deleting !== user.name) setDeleting(user.name);
                      else void change(() => removeUser(user.name))();
                    }}
                  >
                    {deleting === user.name ? `Really delete ${user.name}?` : "Delete"}
                  </button>
                </div>
              )}
            </div>
          );
        })}

        <form
          className="add-form"
          onSubmit={change(async () => {
            await addUser({ username: name, password, role: newRole });
            setName("");
            setPassword("");
          })}
        >
          <h3>New user</h3>
          <Field label="Username" value={name} onChange={setName} disabled={busy} />
          <Field label="Temporary password (at least 10 characters)" value={password} onChange={setPassword} disabled={busy} />
          <label className="field">
            Role
            <RoleSelect label="Role of the new user" value={newRole} roles={roles} onChange={setNewRole} disabled={busy} />
          </label>
          <button type="submit" className="button wide" disabled={busy}>Add user</button>
        </form>
      </section>

      <section className="card settings-card">
        <header>
          <h2>User groups</h2>
        </header>
        <p className="hint">Everyone in a group gets at least the group's role. Tick the groups under each user.</p>
        {groups.map((group) => (
          <div className="settings-row" key={group.name}>
            <strong>{group.name}</strong>
            <span className="user-actions">
              <RoleSelect
                label={`Role of group ${group.name}`}
                value={group.role}
                roles={groupRoles}
                disabled={busy || !mayManage(group.role)}
                onChange={(next) => void change(() => saveUserGroup(group.name, next))()}
              />
              <button
                type="button"
                className="button danger"
                disabled={busy || !mayManage(group.role)}
                onClick={() => void change(() => removeUserGroup(group.name))()}
              >
                Delete
              </button>
            </span>
          </div>
        ))}
        <form
          className="add-form"
          onSubmit={change(async () => {
            await saveUserGroup(groupName.trim(), groupRole);
            setGroupName("");
          })}
        >
          <h3>New group</h3>
          <Field label="Group name" value={groupName} onChange={setGroupName} disabled={busy} />
          <label className="field">
            Role
            <RoleSelect label="Role of the new group" value={groupRole} roles={groupRoles} onChange={setGroupRole} disabled={busy} />
          </label>
          <button type="submit" className="button wide" disabled={busy}>Add group</button>
        </form>
      </section>
    </>
  );
}

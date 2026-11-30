export const ROLES = Object.freeze(['super_admin', 'admin', 'operator', 'support', 'viewer']);
export const PERMISSIONS = Object.freeze({
  super_admin: Object.freeze(['*']),
  admin: Object.freeze(['dashboard:read','analytics:read','users:read','users:write','users:force_logout','users:role','devices:read','crashes:read','crashes:detail','crashes:write','config:read','config:write','releases:read','releases:write','support:read','support:detail','support:write','notifications:read','notifications:write','ai:read','ai:write','ai:approve','ai:generate','privacy:read','privacy:request','retention:preview','audit:read','admins:read','automation:read','automation:write','automation:approve','bots:read','bots:write']),
  operator: Object.freeze(['dashboard:read','analytics:read','users:read','devices:read','crashes:read','crashes:detail','crashes:write','config:read','config:write','releases:read','releases:write','support:read','support:detail','support:write','notifications:read','notifications:write','ai:read','automation:read','automation:write']),
  support: Object.freeze(['dashboard:read','users:read','devices:read','crashes:read','support:read','support:detail','support:write']),
  viewer: Object.freeze(['dashboard:read','analytics:read','users:read','devices:read','crashes:read','config:read','releases:read','notifications:read','audit:read','ai:read','automation:read']),
});

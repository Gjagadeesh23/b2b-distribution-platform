export const guestRoles = {
  SHOPKEEPER: { label: "Shopkeeper", home: "/dashboard" },
  DEALER: { label: "Distributor", home: "/dealer-dashboard" },
  DELIVERY_HELPER: { label: "Delivery", home: "/delivery-helper-dashboard" },
  ADMIN: { label: "Admin", home: "/admin-dashboard" },
};

export function isGuestPath(path) {
  return /^\/guest(?:\/|$)/i.test(path);
}

export const guestRoleKey = "supplylane-guest-role";

export function readGuestRole() {
  const path = window.location.pathname.toLowerCase().replace(/\/$/, "");
  const routeRole = Object.keys(guestRoles).find(role => `/guest${guestRoles[role].home}` === path);
  const stored = sessionStorage.getItem(guestRoleKey);
  return routeRole || (Object.hasOwn(guestRoles, stored) ? stored : "SHOPKEEPER");
}

export function getGuestUser(role) {
  return {
    id: role,
    role,
    name: `Demo ${guestRoles[role].label}`,
    email: `${role.toLowerCase()}@example.invalid`,
    shop_id: 1,
    dealer_id: 1,
  };
}

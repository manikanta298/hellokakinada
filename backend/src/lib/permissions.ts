export const PERMISSIONS = {
  'users.read': 'See users', 'users.write': 'Suspend and edit users', 'roles.write': 'Manage staff roles', 'listings.read': 'See all listings', 'listings.moderate': 'Approve, reject and edit listings',
  'taxonomy.write': 'Manage categories, locations and profile types', 'plans.write': 'Manage plans and ad packages', 'payments.read': 'See payments', 'payments.refund': 'Issue refunds',
  'ads.write': 'Approve and manage ads', 'leads.read': 'See all leads', 'content.write': 'Edit pages and redirects', 'diaries.write': 'Post in HK Diaries', 'banners.write': 'Manage homepage banners', 'media.read': 'See all uploaded files', 'media.delete': 'Delete uploaded files', 'bin.delete': 'Delete for ever from the recycle bin', 'whatsapp.contacts': 'Manage WhatsApp contacts and imports',
  'whatsapp.campaigns': 'Create campaigns', 'whatsapp.approve': 'Approve and resume campaigns', 'settings.write': 'Change system settings', 'audit.read': 'Read audit logs', 'notifications.send': 'Send local updates to members',
} as const
export type Permission = keyof typeof PERMISSIONS

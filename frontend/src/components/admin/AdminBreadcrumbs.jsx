import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { Breadcrumbs, Anchor, Text, Box } from '@mantine/core';
import { IconChevronRight } from '@tabler/icons-react';
import { generateAdminBreadcrumbs } from '../../utils/adminBreadcrumbs';

const AdminBreadcrumbs = () => {
  const { pathname } = useLocation();
  // FAMILY: share translations with the sidebar and mirror separators in RTL.
  const { t, i18n } = useTranslation(['admin', 'shared']);
  const labels = new Map([
    ['Admin', t('shared:labels.admin', 'Admin')],
    ['Data Models', t('shared:labels.dataModels', 'Data Models')],
    ['User Management', t('shared:labels.userManagement', 'User Management')],
    ['Trash', t('sidebar.items.trash', 'Trash')],
    ['Audit Log', t('shared:labels.auditLog', 'Audit Log')],
    ['System Health', t('shared:labels.systemHealth', 'System Health')],
    ['Backup Management', t('shared:labels.backupManagement', 'Backup Management')],
    ['Maintenance', t('sidebar.items.maintenance', 'Maintenance')],
    ['Settings', t('shared:labels.settings', 'Settings')],
    ['Create User', t('family:crumbs.createUser', 'Create User')],
    ['Analytics', t('sidebar.items.analytics', 'Analytics')],
    ['Practices', t('practices.title', 'Practices')],
    ['Edit', t('shared:buttons.edit', 'Edit')],
    ['Create', t('family:crumbs.create', 'Create')],
    ['Users', t('family:crumbs.users', 'Users')],
  ]);
  const crumbs = generateAdminBreadcrumbs(pathname).map(crumb => ({
    ...crumb,
    label: crumb.label.startsWith('Record ')
      ? t('family:crumbs.record', 'Record {{id}}', { id: crumb.label.slice(7) })
      : labels.get(crumb.label) ?? crumb.label,
  }));

  // Hide breadcrumbs on dashboard root (single crumb only)
  if (crumbs.length <= 1) {
    return null;
  }

  return (
    <Box
      px="md"
      py="sm"
      style={{ borderBottom: '1px solid var(--mantine-color-default-border)' }}
    >
      <Breadcrumbs
        separator={
          <IconChevronRight
            style={{ transform: i18n.dir() === 'rtl' ? 'scaleX(-1)' : undefined }}
            size={14}
            color="var(--mantine-color-dimmed)"
          />
        }
      >
        {crumbs.map((crumb, index) =>
          crumb.path ? (
            <Anchor
              key={index}
              component={Link}
              to={crumb.path}
              size="sm"
              c="dimmed"
              underline="hover"
            >
              {crumb.label}
            </Anchor>
          ) : (
            <Text key={index} size="sm" fw={500}>
              {crumb.label}
            </Text>
          )
        )}
      </Breadcrumbs>
    </Box>
  );
};

export default AdminBreadcrumbs;

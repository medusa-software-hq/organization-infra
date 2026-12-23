import * as gcp from '@pulumi/gcp';
import { roleSlug } from './access.ts';
import { organization } from './organization.ts';

/**
 * What an AI assistant may do: see the whole organization, its structure, IAM, resources'
 * metadata, logs and metrics, and change nothing. Neither secrets' values nor what's inside
 * buckets' objects and BigQuery's tables, so not the stacks' Pulumi state either.
 *
 * `roles/viewer` is left out on purpose: by default, Cloud Storage and BigQuery let a project's
 * viewers read the contents of its buckets and datasets.
 */
const aiAssistantRoles = [
  // The organization, its folders and projects
  'roles/browser',
  // IAM policies, and lists of nearly everything, including buckets' objects; also all logs, Data
  // Access audit logs included
  'roles/iam.securityReviewer',
  // Every resource's configuration, as Cloud Asset Inventory has it
  'roles/cloudasset.viewer',
  'roles/logging.viewer',
  'roles/monitoring.viewer',
  // What's in the shared cluster, though not its secrets
  'roles/container.viewer',
  'roles/storage.bucketViewer',
  'roles/bigquery.metadataViewer',
];

/**
 * The AI assistants' service accounts, each its own, so that one can be cut off without the
 * others. The foundation declares them in the Platform project, and must be applied first, as
 * roles can only be granted to accounts that exist.
 */
const aiAssistants = [
  {
    name: 'claude',
    member: 'serviceAccount:ai-assistant-claude@ms-platform-218efaf6.iam.gserviceaccount.com',
  },
];

for (const { name, member } of aiAssistants) {
  for (const role of aiAssistantRoles) {
    new gcp.organizations.IAMMember(`ai-assistant-${name}-${roleSlug(role)}`, {
      orgId: organization.orgId,
      role,
      member,
    });
  }
}

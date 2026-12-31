import { rootProjectId } from '@medusa/infra-common/rootProject';
import * as gcp from '@pulumi/gcp';
import * as k8s from '@pulumi/kubernetes';
import * as pulumi from '@pulumi/pulumi';
import { organizationAdminsGroup } from '../organization.ts';
import { iamApi } from './apis.ts';
import { cluster } from './cluster.ts';
import { platformProject, provider } from './project.ts';

/** The cluster's control plane, as reached through its DNS endpoint, which IAM guards. */
const controlPlaneEndpoint = pulumi.interpolate`https://${cluster.controlPlaneEndpointsConfig.dnsEndpointConfig.endpoint}`;

/** The identity applying this stack, whose short-lived token the control plane accepts. */
const accessToken = gcp.organizations.getClientConfigOutput({ provider }).accessToken;

/** The foundation's identities, which the bootstrap stack keeps in the root project. */
const foundationIdentity = (accountId: string) =>
  `serviceAccount:${accountId}@${rootProjectId}.iam.gserviceaccount.com`;

/** The cluster's IAM; its RBAC adds only what namespaces' provisioners may do. */
const clusterAccess = [
  // Applies this stack, the cluster's contents included
  {
    name: 'organization-provisioner',
    member: foundationIdentity('organization-provisioner'),
    role: 'roles/container.admin',
  },
  // Previews it, reading the cluster's contents, though not its secrets
  {
    name: 'organization-reader',
    member: foundationIdentity('organization-reader'),
    role: 'roles/container.viewer',
  },
  // Looks into the cluster by hand when something goes wrong
  { name: 'organization-admins', member: organizationAdminsGroup, role: 'roles/container.admin' },
].map(
  ({ name, member, role }) =>
    new gcp.projects.IAMMember(
      `${name}-platform-${role.replace('roles/container.', 'container-')}`,
      { project: platformProject.projectId, role, member },
      { provider },
    ),
);

/** Manages what lives inside the shared cluster, as whoever applies this stack. */
export const kubernetesProvider = new k8s.Provider(
  'platform',
  {
    kubeconfig: pulumi.secret(
      pulumi.all([controlPlaneEndpoint, accessToken]).apply(([server, token]) =>
        JSON.stringify({
          apiVersion: 'v1',
          kind: 'Config',
          clusters: [{ name: 'platform', cluster: { server } }],
          users: [{ name: 'applier', user: { token } }],
          contexts: [{ name: 'platform', context: { cluster: 'platform', user: 'applier' } }],
          'current-context': 'platform',
        }),
      ),
    ),
  },
  { dependsOn: clusterAccess },
);

/**
 * Lets a member reach the cluster's control plane, and nothing more: what it may do inside is up
 * to the cluster's RBAC. Also lets it read what the Google provider reads to look the cluster up.
 */
export const clusterConnector = new gcp.projects.IAMCustomRole(
  'platform-cluster-connector',
  {
    project: platformProject.projectId,
    roleId: 'clusterConnector',
    title: 'Cluster connector',
    description: "Reaches the shared cluster's control plane; RBAC decides the rest",
    permissions: [
      'container.clusters.get',
      'container.clusters.connect',
      'compute.instanceGroupManagers.list',
      'resourcemanager.projects.get',
    ],
  },
  { provider, dependsOn: [iamApi] },
);

/**
 * Lets a member find the backend services GKE makes for the Services behind the shared Gateway.
 * IAP's tokens name them by ID as their audience, which an app needs to check the tokens.
 */
export const backendServiceViewer = new gcp.projects.IAMCustomRole(
  'platform-backend-service-viewer',
  {
    project: platformProject.projectId,
    roleId: 'backendServiceViewer',
    title: 'Backend service viewer',
    description: "Finds the backend services that IAP's tokens name as their audience",
    permissions: ['compute.backendServices.get', 'compute.backendServices.list'],
  },
  { provider, dependsOn: [iamApi] },
);

import * as gcp from '@pulumi/gcp';
import * as k8s from '@pulumi/kubernetes';
import * as pulumi from '@pulumi/pulumi';
import { certificateMap, gatewayAccessLabel } from './gateway.ts';
import {
  allowPastIap,
  domainSuffix,
  gatewayAddress,
  internalDomain,
  internalZone,
  organizationMembers,
} from './ingress.ts';
import { backendServiceViewer, clusterConnector, kubernetesProvider } from './kubernetes.ts';
import { platformProject, provider } from './project.ts';

/** The ranges the load balancer's proxies and health checks reach the pods from. */
const loadBalancerRanges = ['35.191.0.0/16', '130.211.0.0/22'];

/** One of a solution's environments, as hosted in the shared cluster. */
export interface HostedEnvironment {
  /** The environment's name, like `staging`. */
  readonly name: string;
  /** The environment's namespace; unless given, `<solution>-<name>`. */
  readonly namespace?: string;
  /**
   * The environment's label under the solution's domain, like `staging` in
   * `app.staging.codefarm.internal.medusa-labs.top`; none serves it at the solution's own domain.
   */
  readonly subdomain?: string;
  /** The environment's project, whose deployer deploys into the namespace. */
  readonly projectId: pulumi.Input<string>;
  /**
   * The service account that deploys into the namespace, declared in this stack, as the cluster's
   * IAM needs it to exist first; unless given, the environment's `app-provisioner@`, which the
   * solution's own stacks declare.
   */
  readonly deployer?: gcp.serviceaccount.Account;
  /**
   * Whether the environment runs untrusted code in sandboxes: pods of GKE Sandbox in a namespace
   * of their own, `<namespace>-sandboxes`, which the service account [manager] of the
   * environment's namespace starts and deletes.
   */
  readonly sandboxes?: { readonly manager: string };
}

/**
 * Hosts a solution in the shared cluster: a namespace per environment that its provisioner
 * deploys into and its reader previews, admitted to the shared Gateway, and a certificate for the
 * hostnames under each environment's domain. The reader is the email of the service account
 * that previews the solution's stacks. Where the solution turns IAP on, it lets in everyone in the
 * organization.
 */
export function hostSolution(
  solutionId: string,
  reader: pulumi.Input<string>,
  environments: readonly HostedEnvironment[],
) {
  const solutionDomain = `${solutionId}.${internalDomain}`;

  const domains = environments.map((environment) => {
    const domain =
      environment.subdomain === undefined
        ? solutionDomain
        : `${environment.subdomain}.${solutionDomain}`;

    return { name: `${solutionId}-${environment.name}`, domain, hostname: `*.${domain}` };
  });

  serveDomains(solutionId, domains);

  allowPastIap(
    solutionId,
    organizationMembers,
    `Hosts of ${solutionId}`,
    `request.host.endsWith(".${solutionDomain}")`,
  );

  for (const environment of environments) {
    hostEnvironment(solutionId, reader, environment);
  }
}

/**
 * Hosts a solution's only environment in the shared cluster, like [hostSolution], but served at
 * the given hosts right under the internal domain, like `<host>.internal.medusa-labs.top`. Where the
 * solution turns IAP on, it lets in nobody but whom [allowPastIap] names.
 */
export function hostSolutionAtHosts(
  solutionId: string,
  reader: pulumi.Input<string>,
  environment: Omit<HostedEnvironment, 'subdomain'>,
  hosts: readonly string[],
) {
  serveDomains(
    solutionId,
    hosts.map((host) => {
      const domain = `${host}.${internalDomain}`;

      return { name: `${solutionId}-${host}`, domain, hostname: domain };
    }),
  );

  hostEnvironment(solutionId, reader, environment);
}

/** A domain the shared Gateway serves for a solution. */
interface ServedDomain {
  /** The name of its resources. */
  readonly name: string;
  /** The domain the certificate is authorized for. */
  readonly domain: string;
  /** What's served: the domain itself, or every hostname right under it, as a wildcard. */
  readonly hostname: string;
}

/** Declares a solution's certificate, for the hostnames it's served at, and their DNS records. */
function serveDomains(solutionId: string, domains: readonly ServedDomain[]) {
  const certificateName = `${solutionId}-${domainSuffix}`;

  const authorizations = domains.map(({ name: servedName, domain, hostname }) => {
    const name = `${servedName}-${domainSuffix}`;

    const authorization = new gcp.certificatemanager.DnsAuthorization(
      name,
      { project: platformProject.projectId, name, domain },
      { provider },
    );

    new gcp.dns.RecordSet(
      `${name}-authorization`,
      {
        project: platformProject.projectId,
        managedZone: internalZone.name,
        name: authorization.dnsResourceRecords.apply((records) => records[0]!.name),
        type: authorization.dnsResourceRecords.apply((records) => records[0]!.type),
        ttl: 300,
        rrdatas: [authorization.dnsResourceRecords.apply((records) => records[0]!.data)],
      },
      { provider },
    );

    // The authorization's record hides the zone's wildcard at this domain and under it
    new gcp.dns.RecordSet(
      hostname === domain ? `${name}-address` : `${name}-wildcard`,
      {
        project: platformProject.projectId,
        managedZone: internalZone.name,
        name: `${hostname}.`,
        type: 'A',
        ttl: 300,
        rrdatas: [gatewayAddress.address],
      },
      { provider },
    );

    return authorization;
  });

  const certificate = new gcp.certificatemanager.Certificate(
    certificateName,
    {
      project: platformProject.projectId,
      name: certificateName,
      managed: {
        domains: domains.map(({ hostname }) => hostname),
        dnsAuthorizations: authorizations.map(({ id }) => id),
      },
    },
    { provider },
  );

  for (const { name: servedName, hostname } of domains) {
    const name = `${servedName}-${domainSuffix}`;

    new gcp.certificatemanager.CertificateMapEntry(
      name,
      {
        project: platformProject.projectId,
        name,
        map: certificateMap.name,
        hostname,
        certificates: [certificate.id],
      },
      { provider },
    );
  }
}

/** The ranges inside the network, and the metadata server's, which sandboxes may not reach. */
const privateRanges = [
  '10.0.0.0/8',
  '172.16.0.0/12',
  '192.168.0.0/16',
  '100.64.0.0/10',
  '169.254.0.0/16',
];

/**
 * Declares an environment's namespace, lets its provisioner deploy there and nowhere else, and
 * lets the solution's reader see it.
 */
function hostEnvironment(
  solutionId: string,
  reader: pulumi.Input<string>,
  environment: HostedEnvironment,
) {
  const resourceName = `${solutionId}-${environment.name}`;
  const namespaceName = environment.namespace ?? resourceName;
  const opts = { provider: kubernetesProvider };

  const namespace = new k8s.core.v1.Namespace(
    resourceName,
    { metadata: { name: namespaceName, labels: gatewayAccessLabel } },
    opts,
  ).metadata.name;

  // The one small node is shared by every environment, so none may take more than its share
  new k8s.core.v1.ResourceQuota(
    resourceName,
    {
      metadata: { name: 'environment', namespace },
      spec: {
        hard: {
          'requests.cpu': '400m',
          'requests.memory': '1Gi',
          'limits.memory': '1536Mi',
          pods: '10',
        },
      },
    },
    opts,
  );

  // What containers that don't say otherwise get, since the quota needs every one to say
  new k8s.core.v1.LimitRange(
    resourceName,
    {
      metadata: { name: 'defaults', namespace },
      spec: {
        limits: [
          {
            type: 'Container',
            defaultRequest: { cpu: '20m', memory: '64Mi' },
            default: { memory: '128Mi' },
          },
        ],
      },
    },
    opts,
  );

  // Reached only by its own pods and the load balancer, not by other environments
  new k8s.networking.v1.NetworkPolicy(
    resourceName,
    {
      metadata: { name: 'same-namespace-and-load-balancer', namespace },
      spec: {
        podSelector: {},
        policyTypes: ['Ingress'],
        ingress: [
          { from: [{ podSelector: {} }] },
          { from: loadBalancerRanges.map((cidr) => ({ ipBlock: { cidr } })) },
        ],
      },
    },
    opts,
  );

  const provisioner =
    environment.deployer?.email ??
    pulumi.interpolate`app-provisioner@${environment.projectId}.iam.gserviceaccount.com`;

  if (environment.sandboxes !== undefined) {
    hostSandboxes(namespaceName, reader, environment.sandboxes.manager);
  }

  new gcp.projects.IAMMember(
    `${resourceName}-app-provisioner-cluster-connector`,
    {
      project: platformProject.projectId,
      role: clusterConnector.name,
      member: pulumi.interpolate`serviceAccount:${provisioner}`,
    },
    { provider },
  );

  // Tells the app, as it's deployed, what audience IAP's tokens for it have
  new gcp.projects.IAMMember(
    `${resourceName}-app-provisioner-backend-service-viewer`,
    {
      project: platformProject.projectId,
      role: backendServiceViewer.name,
      member: pulumi.interpolate`serviceAccount:${provisioner}`,
    },
    { provider },
  );

  const subjects = [{ kind: 'User', name: provisioner, apiGroup: 'rbac.authorization.k8s.io' }];

  new k8s.rbac.v1.RoleBinding(
    `${resourceName}-app-provisioner-edit`,
    {
      metadata: { name: 'app-provisioner-edit', namespace },
      roleRef: { kind: 'ClusterRole', name: 'edit', apiGroup: 'rbac.authorization.k8s.io' },
      subjects,
    },
    opts,
  );

  // `edit` covers Kubernetes' own kinds; these route the environment, configure its backends, and
  // mount its secrets
  const gatewayResources = new k8s.rbac.v1.Role(
    `${resourceName}-gateway-resources`,
    {
      metadata: { name: 'gateway-resources', namespace },
      rules: [
        {
          apiGroups: ['gateway.networking.k8s.io'],
          resources: ['httproutes'],
          verbs: ['*'],
        },
        {
          apiGroups: ['networking.gke.io'],
          resources: ['gcpbackendpolicies', 'healthcheckpolicies'],
          verbs: ['*'],
        },
        // What the Secret Manager add-on mounts into the environment's pods
        {
          apiGroups: ['secrets-store.csi.x-k8s.io'],
          resources: ['secretproviderclasses'],
          verbs: ['*'],
        },
      ],
    },
    opts,
  );

  new k8s.rbac.v1.RoleBinding(
    `${resourceName}-app-provisioner-gateway-resources`,
    {
      metadata: { name: 'app-provisioner-gateway-resources', namespace },
      roleRef: {
        kind: 'Role',
        name: gatewayResources.metadata.name,
        apiGroup: 'rbac.authorization.k8s.io',
      },
      subjects,
    },
    opts,
  );

  new gcp.projects.IAMMember(
    `${resourceName}-reader-cluster-connector`,
    {
      project: platformProject.projectId,
      role: clusterConnector.name,
      member: pulumi.interpolate`serviceAccount:${reader}`,
    },
    { provider },
  );

  const readers = [{ kind: 'User', name: reader, apiGroup: 'rbac.authorization.k8s.io' }];

  new k8s.rbac.v1.RoleBinding(
    `${resourceName}-reader-view`,
    {
      metadata: { name: 'reader-view', namespace },
      roleRef: { kind: 'ClusterRole', name: 'view', apiGroup: 'rbac.authorization.k8s.io' },
      subjects: readers,
    },
    opts,
  );

  const gatewayResourcesView = new k8s.rbac.v1.Role(
    `${resourceName}-gateway-resources-view`,
    {
      metadata: { name: 'gateway-resources-view', namespace },
      rules: [
        {
          apiGroups: ['gateway.networking.k8s.io'],
          resources: ['httproutes'],
          verbs: ['get', 'list', 'watch'],
        },
        {
          apiGroups: ['networking.gke.io'],
          resources: ['gcpbackendpolicies', 'healthcheckpolicies'],
          verbs: ['get', 'list', 'watch'],
        },
        {
          apiGroups: ['secrets-store.csi.x-k8s.io'],
          resources: ['secretproviderclasses'],
          verbs: ['get', 'list', 'watch'],
        },
      ],
    },
    opts,
  );

  new k8s.rbac.v1.RoleBinding(
    `${resourceName}-reader-gateway-resources-view`,
    {
      metadata: { name: 'reader-gateway-resources-view', namespace },
      roleRef: {
        kind: 'Role',
        name: gatewayResourcesView.metadata.name,
        apiGroup: 'rbac.authorization.k8s.io',
      },
      subjects: readers,
    },
    opts,
  );
}

/**
 * Declares the namespace an environment's sandboxes run in: pods of GKE Sandbox, which the
 * environment's [manager] service account starts and deletes, holding untrusted code. Nothing
 * reaches them, and they reach only DNS, the environment's own namespace and the internet, not
 * the network's other addresses or the metadata server.
 */
function hostSandboxes(
  environmentNamespace: string,
  reader: pulumi.Input<string>,
  manager: string,
) {
  const resourceName = `${environmentNamespace}-sandboxes`;
  const opts = { provider: kubernetesProvider };

  const namespace = new k8s.core.v1.Namespace(
    resourceName,
    {
      metadata: {
        name: resourceName,
        // Sandboxes run as root in their own kernel, but never privileged or on the host's network
        labels: { 'pod-security.kubernetes.io/enforce': 'baseline' },
      },
    },
    opts,
  ).metadata.name;

  // The sandbox node is shared by every environment's sandboxes; a pod past the quota waits
  new k8s.core.v1.ResourceQuota(
    resourceName,
    {
      metadata: { name: 'sandboxes', namespace },
      spec: {
        hard: {
          'requests.cpu': '750m',
          'requests.memory': '3Gi',
          'limits.memory': '9Gi',
          pods: '3',
        },
      },
    },
    opts,
  );

  new k8s.core.v1.LimitRange(
    resourceName,
    {
      metadata: { name: 'defaults', namespace },
      spec: {
        limits: [
          {
            type: 'Container',
            defaultRequest: { cpu: '250m', memory: '1Gi' },
            default: { memory: '3Gi' },
          },
        ],
      },
    },
    opts,
  );

  new k8s.networking.v1.NetworkPolicy(
    resourceName,
    {
      metadata: { name: 'isolated', namespace },
      spec: {
        podSelector: {},
        policyTypes: ['Ingress', 'Egress'],
        ingress: [],
        egress: [
          {
            // The cluster's DNS, and NodeLocal DNSCache, which answers it on each node
            to: [
              {
                namespaceSelector: {
                  matchLabels: { 'kubernetes.io/metadata.name': 'kube-system' },
                },
                podSelector: { matchLabels: { 'k8s-app': 'kube-dns' } },
              },
              {
                namespaceSelector: {
                  matchLabels: { 'kubernetes.io/metadata.name': 'kube-system' },
                },
                podSelector: { matchLabels: { 'k8s-app': 'node-local-dns' } },
              },
              { ipBlock: { cidr: '169.254.20.10/32' } },
            ],
            ports: [
              { protocol: 'UDP', port: 53 },
              { protocol: 'TCP', port: 53 },
            ],
          },
          {
            to: [
              {
                namespaceSelector: {
                  matchLabels: { 'kubernetes.io/metadata.name': environmentNamespace },
                },
              },
            ],
          },
          { to: [{ ipBlock: { cidr: '0.0.0.0/0', except: privateRanges } }] },
        ],
      },
    },
    opts,
  );

  const sandboxManager = new k8s.rbac.v1.Role(
    `${resourceName}-manager`,
    {
      metadata: { name: 'sandbox-manager', namespace },
      rules: [
        {
          apiGroups: [''],
          resources: ['pods'],
          verbs: ['create', 'get', 'list', 'watch', 'delete'],
        },
        { apiGroups: [''], resources: ['pods/log'], verbs: ['get'] },
      ],
    },
    opts,
  );

  new k8s.rbac.v1.RoleBinding(
    `${resourceName}-manager`,
    {
      metadata: { name: 'sandbox-manager', namespace },
      roleRef: {
        kind: 'Role',
        name: sandboxManager.metadata.name,
        apiGroup: 'rbac.authorization.k8s.io',
      },
      subjects: [{ kind: 'ServiceAccount', name: manager, namespace: environmentNamespace }],
    },
    opts,
  );

  new k8s.rbac.v1.RoleBinding(
    `${resourceName}-reader-view`,
    {
      metadata: { name: 'reader-view', namespace },
      roleRef: { kind: 'ClusterRole', name: 'view', apiGroup: 'rbac.authorization.k8s.io' },
      subjects: [{ kind: 'User', name: reader, apiGroup: 'rbac.authorization.k8s.io' }],
    },
    opts,
  );
}

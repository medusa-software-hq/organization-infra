import * as gcp from '@pulumi/gcp';
import * as k8s from '@pulumi/kubernetes';
import * as pulumi from '@pulumi/pulumi';
import { certificateMap, gatewayAccessLabel } from './gateway.ts';
import { gatewayAddress, internalDomain, internalZone } from './ingress.ts';
import { clusterConnector, kubernetesProvider } from './kubernetes.ts';
import { platformProject, provider } from './project.ts';

/** The ranges the load balancer's proxies and health checks reach the pods from. */
const loadBalancerRanges = ['35.191.0.0/16', '130.211.0.0/22'];

/** One of a solution's environments, as hosted in the shared cluster. */
export interface HostedEnvironment {
  /** The environment's name, like `staging`; its namespace is `<solution>-<name>`. */
  readonly name: string;
  /**
   * The environment's label under the solution's domain, like `staging` in
   * `app.staging.codefarm.internal.medusa.software`; none serves it at the solution's own domain.
   */
  readonly subdomain?: string;
  /**
   * Whether the environment's domain itself is served too, like
   * `codefarm-gen2.internal.medusa.software`, besides the hostnames under it.
   */
  readonly servesDomain?: boolean;
  /** The environment's project, whose deployer deploys into the namespace. */
  readonly projectId: pulumi.Input<string>;
  /**
   * The ID of the service account in the environment's project that deploys into the namespace;
   * `app-provisioner` unless given.
   */
  readonly deployer?: string;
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
 * that previews the solution's stacks.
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

    const authorization = new gcp.certificatemanager.DnsAuthorization(
      `${solutionId}-${environment.name}`,
      {
        project: platformProject.projectId,
        name: `${solutionId}-${environment.name}`,
        domain,
      },
      { provider },
    );

    new gcp.dns.RecordSet(
      `${solutionId}-${environment.name}-authorization`,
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

    // The authorization's record hides the zone's wildcard under this domain
    new gcp.dns.RecordSet(
      `${solutionId}-${environment.name}-wildcard`,
      {
        project: platformProject.projectId,
        managedZone: internalZone.name,
        name: `*.${domain}.`,
        type: 'A',
        ttl: 300,
        rrdatas: [gatewayAddress.address],
      },
      { provider },
    );

    // The authorization's record is under the domain, which hides the zone's wildcard there too
    if (environment.servesDomain === true) {
      new gcp.dns.RecordSet(
        `${solutionId}-${environment.name}-domain`,
        {
          project: platformProject.projectId,
          managedZone: internalZone.name,
          name: `${domain}.`,
          type: 'A',
          ttl: 300,
          rrdatas: [gatewayAddress.address],
        },
        { provider },
      );
    }

    return { environment, domain, authorization };
  });

  /** The hostnames an environment is served at, which the certificate covers. */
  const hostnames = ({ environment, domain }: (typeof domains)[number]) =>
    environment.servesDomain === true ? [domain, `*.${domain}`] : [`*.${domain}`];

  const certificate = new gcp.certificatemanager.Certificate(
    solutionId,
    {
      project: platformProject.projectId,
      name: solutionId,
      managed: {
        domains: domains.flatMap(hostnames),
        dnsAuthorizations: domains.map(({ authorization }) => authorization.id),
      },
    },
    { provider },
  );

  for (const entry of domains) {
    const { environment, domain } = entry;

    for (const hostname of hostnames(entry)) {
      // The wildcard's entry keeps the name it always had, so existing entries stay as they are
      const entryName =
        hostname === domain
          ? `${solutionId}-${environment.name}-domain`
          : `${solutionId}-${environment.name}`;

      new gcp.certificatemanager.CertificateMapEntry(
        entryName,
        {
          project: platformProject.projectId,
          name: entryName,
          map: certificateMap.name,
          hostname,
          certificates: [certificate.id],
        },
        { provider },
      );
    }

    hostEnvironment(solutionId, reader, environment);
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
  const opts = { provider: kubernetesProvider };

  const namespace = new k8s.core.v1.Namespace(
    resourceName,
    { metadata: { name: resourceName, labels: gatewayAccessLabel } },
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

  const provisioner = pulumi.interpolate`${environment.deployer ?? 'app-provisioner'}@${environment.projectId}.iam.gserviceaccount.com`;

  if (environment.sandboxes !== undefined) {
    hostSandboxes(resourceName, reader, environment.sandboxes.manager);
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

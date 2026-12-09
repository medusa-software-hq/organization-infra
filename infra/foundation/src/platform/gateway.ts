import * as gcp from '@pulumi/gcp';
import * as k8s from '@pulumi/kubernetes';
import { certificateManagerApi } from './apis.ts';
import { gatewayAddress } from './ingress.ts';
import { kubernetesProvider } from './kubernetes.ts';
import { platformProject, provider } from './project.ts';

/** The certificates the shared Gateway serves, one entry per hostname that solutions add. */
export const certificateMap = new gcp.certificatemanager.CertificateMap(
  'platform-gateway',
  {
    project: platformProject.projectId,
    name: 'gateway',
    description: "The shared Gateway's certificates",
  },
  { provider, dependsOn: [certificateManagerApi] },
);

/** The label that admits a namespace's HTTPRoutes to the shared Gateway; only this stack sets it. */
export const gatewayAccessLabel = { 'platform.medusa.software/gateway-access': 'shared' };

const gatewayNamespace = new k8s.core.v1.Namespace(
  'platform-gateway',
  { metadata: { name: 'gateway' } },
  { provider: kubernetesProvider },
);

/** The shared Gateway's name and namespace, which solutions' HTTPRoutes refer to as their parent. */
export const sharedGateway = { name: 'shared', namespace: gatewayNamespace.metadata.name };

/**
 * The one load balancer every solution is served through, at the static IP, with the
 * certificates from the map. Solutions attach their HTTPRoutes to its HTTPS listener.
 */
const gateway = new k8s.apiextensions.CustomResource(
  'platform-gateway',
  {
    apiVersion: 'gateway.networking.k8s.io/v1',
    kind: 'Gateway',
    metadata: {
      name: sharedGateway.name,
      namespace: sharedGateway.namespace,
      // The map takes the place of the listeners' `tls`, which can't be set alongside it
      annotations: { 'networking.gke.io/certmap': certificateMap.name },
    },
    spec: {
      gatewayClassName: 'gke-l7-global-external-managed',
      addresses: [{ type: 'NamedAddress', value: gatewayAddress.name }],
      listeners: [
        {
          name: 'https',
          protocol: 'HTTPS',
          port: 443,
          allowedRoutes: {
            namespaces: { from: 'Selector', selector: { matchLabels: gatewayAccessLabel } },
          },
        },
        {
          name: 'http',
          protocol: 'HTTP',
          port: 80,
          allowedRoutes: { namespaces: { from: 'Same' } },
        },
      ],
    },
  },
  { provider: kubernetesProvider },
);

// Plain HTTP only redirects to HTTPS, for every hostname
new k8s.apiextensions.CustomResource(
  'platform-gateway-https-redirect',
  {
    apiVersion: 'gateway.networking.k8s.io/v1',
    kind: 'HTTPRoute',
    metadata: { name: 'https-redirect', namespace: sharedGateway.namespace },
    spec: {
      parentRefs: [{ name: gateway.metadata.name, sectionName: 'http' }],
      rules: [
        {
          filters: [
            {
              type: 'RequestRedirect',
              requestRedirect: { scheme: 'https', statusCode: 301 },
            },
          ],
        },
      ],
    },
  },
  { provider: kubernetesProvider },
);

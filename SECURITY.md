# Security Policy

## Supported Versions

Only the latest stable version published through the official OpenTick GitHub release channels is guaranteed to receive security updates.

| Version | Supported |
|---|---|
| Latest stable release | Yes |
| Previous stable releases | No guaranteed security updates |
| Development builds and pre-releases | No guaranteed security updates |

Reports affecting older versions are still welcome, particularly where the vulnerability also affects the latest stable release.

## Scope

This security policy covers security vulnerabilities affecting the OpenTick project, including:

- The OpenTick desktop application and its internal functionality.
- Application permissions, authentication and authorisation mechanisms.
- Pack importing, processing, validation and permission enforcement.
- User data, including tasks, records, reminders, backups, imports and exports.
- Application interfaces and communication with external services.
- Official installers, release artefacts and application update mechanisms.
- Third-party dependencies where their integration introduces a vulnerability.
- First-party APIs and services maintained by the OpenTick project.

Vulnerabilities in unrelated third-party applications, services or infrastructure are outside the scope of this policy.

## Reporting a Vulnerability

Security vulnerabilities must be reported privately rather than disclosed through public GitHub Issues, Discussions or Pull Requests.

Reports can be submitted through either of the following channels:

- **GitHub:** GitHub's Private Vulnerability Reporting feature, accessible through the repository's **Security** tab using **Report a vulnerability**, where the feature is enabled.
- **Email:** dev.opentick@outlook.com

Depending on the severity and potential impact of the vulnerability, different levels of priority may be assigned.

| Severity | Examples | Contact |
|---|---|---|
| **Critical** | Breaking or bypassing encryption; unauthorised remote code execution; complete authentication bypass; compromise of application signing credentials or update distribution. | GitHub Private Vulnerability Reporting or dev.opentick@outlook.com |
| **High** | Unauthorised access to sensitive user data; privilege escalation; bypassing application permission restrictions; unauthorised modification or deletion of user data; serious file system access vulnerabilities. | GitHub Private Vulnerability Reporting or dev.opentick@outlook.com |
| **Medium** | Security-control bypasses; exploitable injection vulnerabilities; unauthorised access to restricted application functionality; crafted input or imported content causing exploitable denial of service. | GitHub Private Vulnerability Reporting or dev.opentick@outlook.com |
| **Low** | Limited information disclosure; minor security weaknesses with restricted impact; vulnerabilities requiring unusual conditions or substantial user interaction. | GitHub Private Vulnerability Reporting or dev.opentick@outlook.com |

Severity classifications are indicative. The actual severity of a vulnerability will depend on its exploitability, potential impact, affected users and the conditions required to exploit it.

### Examples of Reportable Security Vulnerabilities

The following are examples of security issues that should be reported privately.

**Cryptography and encryption**
- Bypassing encryption or decryption protections.
- Recovering protected information without the intended encryption key.
- Insecure storage or handling of cryptographic keys.
- Weaknesses in cryptographic verification or authentication.

**Authentication and authorisation**
- Bypassing authentication requirements.
- Accessing restricted functionality without the required permissions.
- Escalating privileges beyond those granted to a user or application component.
- Circumventing permission restrictions imposed on imported packs.

**Data security and privacy**
- Accessing another user's private information.
- Unauthorised reading, modification or deletion of application data.
- Exposing sensitive information through logs, exports or network communications.
- Unauthorised access to backups or protected application files.

**Application and input vulnerabilities**
- Crafted input resulting in exploitable application freezes or crashes.
- HTML or JavaScript injection affecting application security.
- Malicious imported content accessing privileged application functionality.
- Vulnerabilities allowing unauthorised file system access.
- Path traversal vulnerabilities involving application imports or exports.

**Pack security**
- Bypassing the permissions declared by a pack.
- Accessing data or functionality beyond a pack's granted permissions.
- Malicious pack content compromising application security.
- Exploiting pack validation or processing to access restricted resources.

**Application distribution and supply chain**
- Compromised official application releases.
- Vulnerabilities in update verification.
- Exposure of signing credentials or other sensitive distribution secrets.
- Malicious or compromised dependencies introducing vulnerabilities.

**Denial of service**
- Crafted content causing the application to become persistently unresponsive.
- Malformed imported files or packs causing exploitable resource exhaustion.
- Vulnerabilities allowing an attacker to disrupt another user's application through content processed by OpenTick.

A normal application crash or UI defect is not necessarily a security vulnerability. For example, a crash caused only by a user manually entering unusual text is ordinarily a bug report unless it introduces an additional security impact.

## Non-Security Issues

Ordinary application bugs and functional problems should be reported through [GitHub Issues](https://github.com/JebbyCodes/OpenTick/issues).

Examples include:

- UI and rendering defects.
- Incorrect application behaviour.
- Ordinary application crashes.
- Performance and responsiveness problems without a security impact.
- Broken functionality or unexpected results.
- Minor compatibility issues.
- Incorrect reminder or task behaviour.

When uncertain whether an issue has security implications, contact the developer privately rather than publishing the details.

## Information to Include in a Security Report

When reporting a vulnerability, please include as much of the following information as possible:

- A clear description of the vulnerability.
- The affected OpenTick version.
- The affected operating system and relevant environment details.
- Steps to reproduce the vulnerability.
- A proof of concept or other supporting evidence, where possible.
- The expected and actual application behaviour.
- The potential security impact and severity.
- Any relevant application logs, with sensitive information removed.

Please do not include passwords, authentication tokens, API keys or unrelated personal information in reports or attachments.

## Responsible Disclosure

Security researchers are expected to:

- Report vulnerabilities privately and promptly.
- Avoid publicly disclosing vulnerabilities before coordinating with the developer.
- Avoid accessing, modifying, deleting or distributing information belonging to other users.
- Avoid destructive testing or disruption of production services.
- Only test systems and accounts they own or have explicit permission to test.
- Stop testing if sensitive information belonging to another person is encountered.
- Provide sufficient information to allow the vulnerability to be investigated and reproduced.

## Vulnerability Handling

Following receipt of a vulnerability report, the developer will endeavour to:

1. Acknowledge receipt of the report.
2. Investigate and validate the reported vulnerability.
3. Assess its severity, potential impact and affected versions.
4. Develop and test an appropriate remediation.
5. Publish a security fix or updated application release where necessary.
6. Disclose relevant vulnerability information through an appropriate security advisory.

Researchers may be credited in the relevant security advisory or release information, subject to their preference.

No fixed response or remediation timeframe is guaranteed.

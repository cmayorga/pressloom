import type { ReactNode } from "react";
import type { SiteLegal } from "@pressloom/config";

/**
 * Generic English legal texts for the example site, written with the EU GDPR and ePrivacy
 * rules in mind. The owner's details come from LEGAL_* in .env. They are a starting point,
 * not legal advice: adapt them to your jurisdiction and have a lawyer review them.
 */
export const legalEn: SiteLegal<ReactNode> = {
  requiredLabels: {
    name: "owner",
    id: "company or tax number",
    address: "address",
    email: "contact email",
  },
  updatedLabel: "Last updated",
  pendingLabel: "pending",
  notice: {
    title: "Legal notice",
    updated: "15 December 2026",
    render: ({ siteName, host, info, paths, field }) => (
      <>
        <h2>Who runs this site</h2>
        <p>
          The website {host} (&ldquo;{siteName}&rdquo;) is owned and run by:
        </p>
        <ul>
          <li>Owner: {field(info.name, "owner")}</li>
          <li>Company or tax number: {field(info.id, "company or tax number")}</li>
          <li>Address: {field(info.address, "address")}</li>
          <li>Email: {field(info.email, "contact email")}</li>
          {info.registry ? <li>Registration: {info.registry}</li> : null}
        </ul>

        <h2>Satire</h2>
        <p>
          {siteName} is a humour and satire publication. Every story, person, place, company and
          quote on it is invented. Any resemblance to real people or events is a coincidence.
          Nothing published here should be taken as news or as a statement of fact.
        </p>

        <h2>Use of the site</h2>
        <p>
          Reading {siteName} is free and needs no registration. Visitors agree to use it lawfully
          and not to disrupt it or copy its content in bulk.
        </p>

        <h2>Intellectual property</h2>
        <p>
          The texts, images, design and brand of {siteName} belong to its owner or are used with
          permission. Sharing links to stories is welcome; republishing them in full needs written
          permission.
        </p>

        <h2>Images made with AI</h2>
        <p>
          The photographs that illustrate the stories are generated with artificial intelligence and
          labelled as such. They show no real people or events.
        </p>

        <h2>Advertising</h2>
        <p>
          {siteName} is funded by advertising. How ads and their cookies work is explained in the{" "}
          <a href={paths.privacy}>privacy policy</a> and the{" "}
          <a href={paths.cookies}>cookie policy</a>.
        </p>
      </>
    ),
  },
  privacy: {
    title: "Privacy policy",
    updated: "15 December 2026",
    render: ({ siteName, info, paths, field }) => {
      const email = field(info.email, "contact email");
      return (
        <>
          <p>
            This policy explains which personal data are processed when you visit {siteName}, why,
            and what rights you have.
          </p>

          <h2>Controller</h2>
          <p>
            {field(info.name, "owner")} ({field(info.id, "company or tax number")}),{" "}
            {field(info.address, "address")}. Contact: {email}.
          </p>

          <h2>What we process and why</h2>
          <ul>
            <li>
              <strong>Server logs</strong> (IP address, browser, page and time), kept for a short
              time to run the site and keep it secure. Legal basis: legitimate interest.
            </li>
            <li>
              <strong>Advertising</strong>, only if you consent: the ad provider may use cookies or
              similar technologies to show and measure ads. Legal basis: consent, which you can
              withdraw at any time from &ldquo;Cookie settings&rdquo; at the bottom of every page.
            </li>
            <li>
              <strong>Emails you send us</strong>, only to answer them. Legal basis: legitimate
              interest.
            </li>
          </ul>
          <p>
            {siteName} has no reader accounts, does not sell personal data and does not make
            automated decisions about you.
          </p>

          <h2>Who else receives data</h2>
          <p>
            The hosting provider and, if you consent, the advertising provider, acting as processors
            or as independent controllers as their own terms describe. Some of them may process data
            outside your country under the safeguards the law requires.
          </p>

          <h2>Your rights</h2>
          <p>
            You can ask for access, rectification, erasure, restriction, portability or object to
            processing by writing to {email}. You can also complain to your data protection
            authority.
          </p>

          <p>
            Cookies are explained in the <a href={paths.cookies}>cookie policy</a>.
          </p>
        </>
      );
    },
  },
  cookies: {
    title: "Cookie policy",
    updated: "15 December 2026",
    render: ({ siteName, siteId, paths }) => (
      <>
        <p>
          Cookies are small files a website stores in your browser. These are the ones {siteName}{" "}
          uses.
        </p>
        <table>
          <thead>
            <tr>
              <th>Cookie</th>
              <th>Set by</th>
              <th>Purpose</th>
              <th>Duration</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{siteId}.session_token and similar</td>
              <td>{siteName}</td>
              <td>
                Technical: keeps editors signed in to the internal dashboard. Readers never get it.
              </td>
              <td>Session, up to 7 days</td>
            </tr>
            <tr>
              <td>Advertising cookies</td>
              <td>The ad provider</td>
              <td>Show and measure ads. Only with your consent.</td>
              <td>As the provider sets</td>
            </tr>
          </tbody>
        </table>
        <p>
          When ads are enabled, a consent banner lets you accept or reject advertising cookies, and
          &ldquo;Cookie settings&rdquo; at the bottom of every page lets you change your choice. You
          can also block or delete cookies in your browser. {siteName} uses no analytics cookies.
        </p>
        <p>
          More about personal data in the <a href={paths.privacy}>privacy policy</a>.
        </p>
      </>
    ),
  },
};

const ANTHROPIC_API_URL = "https://api.anthropic.com/v1/messages";

async function callClaude(prompt: string, maxTokens: number): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY not set");

  const model = process.env.CLAUDE_MODEL || "claude-sonnet-4-20250514";

  const response = await fetch(ANTHROPIC_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      messages: [{ role: "user", content: prompt }],
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Claude API error (${response.status}): ${error}`);
  }

  const data = (await response.json()) as {
    content: { type: string; text: string }[];
  };

  return data.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("");
}

export async function extractJobData(postingText: string, user: any) {
  if (postingText.length > 15000) {
    postingText = postingText.slice(0, 15000);
  }

  const profileParts: string[] = [];
  if (user.targetRole) profileParts.push(`Target role: ${user.targetRole}`);
  if (user.experienceYears)
    profileParts.push(`Experience: ${user.experienceYears} years`);
  if (user.skills?.length)
    profileParts.push(`Key skills: ${user.skills.join(", ")}`);
  if (user.preferredLocations?.length)
    profileParts.push(`Preferred locations: ${user.preferredLocations.join(", ")}`);
  if (user.targetSalaryMin && user.targetSalaryMax)
    profileParts.push(`Salary range: $${user.targetSalaryMin}-$${user.targetSalaryMax}`);

  const profileSection = profileParts.length > 0
    ? profileParts.join("\n")
    : "No profile info provided";
  const resumeSection = user.resumeText || "No resume provided";

  const prompt = `You are an expert job market analyst and career advisor.

Analyze the following job posting and compare it against my resume and profile.
Extract all structured data from the posting and assess my fit.

<job_posting>
${postingText}
</job_posting>

<my_resume>
${resumeSection}
</my_resume>

<my_profile>
${profileSection}
</my_profile>

Instructions:
1. Extract ALL available information from the job posting
2. If a field is not mentioned in the posting, use null for strings and empty arrays for lists
3. For match_score, be realistic — consider years of experience, specific technologies, and domain knowledge
4. For suggested_talking_points, reference SPECIFIC items from my resume that align with this role
5. For potential_gaps, only list significant gaps, not minor ones

Return ONLY valid JSON (no markdown fences, no explanation) matching this exact schema:
{
  "company_name": "string",
  "company_summary": "string (1-2 sentences about what the company does)",
  "role_title": "string",
  "role_summary": "string (2-3 sentences summarizing the role)",
  "required_skills": ["string"],
  "nice_to_have_skills": ["string"],
  "experience_level": "junior|mid|senior|staff|principal",
  "salary_range": "string or null",
  "location": "string",
  "remote_policy": "remote|hybrid|onsite|not_specified",
  "key_technologies": ["string"],
  "match_score": number (0-100),
  "matching_strengths": ["string"],
  "potential_gaps": ["string"],
  "interview_focus_areas": ["string"],
  "suggested_talking_points": ["string"]
}`;

  const text = await callClaude(prompt, 2000);

  const cleaned = text
    .trim()
    .replace(/^```json\s*/, "")
    .replace(/^```\s*/, "")
    .replace(/\s*```$/, "")
    .trim();

  const result = JSON.parse(cleaned);

  // Ensure non-null arrays
  for (const key of [
    "required_skills", "nice_to_have_skills", "key_technologies",
    "matching_strengths", "potential_gaps", "interview_focus_areas",
    "suggested_talking_points",
  ]) {
    if (!result[key]) result[key] = [];
  }

  return result;
}

export async function generateCoverLetter(
  application: any,
  analysis: any,
  user: any,
  tone: string
): Promise<string> {
  const resumeSection = user.resumeText || "No resume provided";

  let postingSection: string;
  if (application.rawPostingText) {
    postingSection = application.rawPostingText.slice(0, 10000);
  } else {
    postingSection = `Company: ${application.companyName || ""}\nRole: ${application.roleTitle || ""}`;
    if (analysis?.roleSummary) {
      postingSection += `\nRole Summary: ${analysis.roleSummary}`;
    }
  }

  const prompt = `You are an expert cover letter writer.

Write a cover letter for the following job application. The letter should be ${tone} in tone.

<job_posting>
${postingSection}
</job_posting>

<my_resume>
${resumeSection}
</my_resume>

<applicant_name>${user.fullName}</applicant_name>

Instructions:
1. Write 3-4 paragraphs maximum
2. Reference SPECIFIC experiences from the resume that are relevant to this role
3. Do NOT use generic phrases like "I am writing to express my interest" or "I believe I would be a great fit"
4. Do NOT include placeholders like [Company Name] — use the actual company and role names
5. Be specific about what the applicant brings and why this role is a good match
6. Match the tone: professional = formal but warm, conversational = friendly and direct, enthusiastic = energetic and passionate
7. Do NOT include a header, date, or address block — just the letter body
8. End with "Best regards," followed by the applicant's full name on the next line

Return ONLY the cover letter text, no commentary.`;

  return callClaude(prompt, 1500);
}
import type { NativeFlowDefinition } from "@/lib/whatsapp/flows"

const serviceRequest: NativeFlowDefinition = {
  name: "Homecare Service Request",
  categories: ["LEAD_GENERATION"],
  status: "DRAFT",
  updatedAt: new Date(0).toISOString(),
  screens: [{ id: "SERVICE_REQUEST", title: "Homecare service request", heading: "Tell us what care you need",
    subheading: "The agency team will confirm caregiver availability and pricing.", buttonLabel: "Send service request", fields: [
      { id: "customer_name", type: "TextInput", name: "customer_name", label: "Your name", required: true },
      { id: "service_category", type: "Dropdown", name: "service_category", label: "Service category", required: true, options: [
        { id: "home_care", title: "Home Care" }, { id: "home_nursing", title: "Home Nursing" },
      ] },
      { id: "service_type", type: "Dropdown", name: "service_type", label: "Service needed", required: true, options: [
        { id: "cook", title: "Cook" }, { id: "baby_care", title: "Baby Care" }, { id: "maid", title: "Maid" },
        { id: "elderly_care", title: "Elderly Care" }, { id: "home_nursing", title: "Home Nursing" }, { id: "physiotherapy", title: "Physiotherapy (part-time only)" },
      ] },
      { id: "requirements", type: "TextArea", name: "requirements", label: "Care requirements", required: true },
      { id: "schedule", type: "TextInput", name: "schedule", label: "Preferred hours and days", required: true },
      { id: "service_area", type: "TextInput", name: "service_area", label: "Area in Chennai", required: true },
      { id: "start_date", type: "DatePicker", name: "start_date", label: "Preferred start date", required: true },
    ] }],
}

const jobSeeker: NativeFlowDefinition = {
  name: "Homecare Job Seeker Registration",
  categories: ["SIGN_UP"],
  status: "DRAFT",
  updatedAt: new Date(0).toISOString(),
  screens: [{ id: "JOB_SEEKER_REGISTRATION", title: "Job seeker registration", heading: "Register for homecare work",
    subheading: "The agency team will review your details and explain any verification steps.", buttonLabel: "Submit registration", fields: [
      { id: "candidate_name", type: "TextInput", name: "candidate_name", label: "Full name", required: true },
      { id: "candidate_age", type: "TextInput", name: "candidate_age", label: "Age", required: true },
      { id: "job_role", type: "Dropdown", name: "job_role", label: "Role you are applying for", required: true, options: [
        { id: "cook", title: "Cook" }, { id: "baby_care", title: "Baby Care" }, { id: "maid", title: "Maid" },
        { id: "elderly_care", title: "Elderly Care" }, { id: "home_nursing", title: "Home Nursing" }, { id: "physiotherapy", title: "Physiotherapy" },
      ] },
      { id: "experience", type: "TextArea", name: "experience", label: "Experience and references", required: true },
      { id: "work_area", type: "TextInput", name: "work_area", label: "Current and preferred work areas", required: true },
      { id: "work_type", type: "RadioButtonsGroup", name: "work_type", label: "Work preference", required: true, options: [
        { id: "part_time", title: "Part-time" }, { id: "full_time", title: "Full-time" }, { id: "live_in", title: "Live-in" },
      ] },
      { id: "languages", type: "TextInput", name: "languages", label: "Languages spoken", required: true },
      { id: "expected_pay", type: "TextInput", name: "expected_pay", label: "Expected pay", required: true },
      { id: "joining_date", type: "DatePicker", name: "joining_date", label: "Available joining date", required: true },
    ] }],
}

export function homecareNativeFlowPresets(workspaceName: string, slug: string): NativeFlowDefinition[] {
  const prefix = slug.startsWith("sai-mangala") ? "sai_mangala" : "muruga"
  const brand = workspaceName.replace(/\s+Homecare Service$/i, "").trim() || workspaceName
  return [
    { ...serviceRequest, id: `${prefix}_homecare_service_request`, name: `${brand} Homecare Service Request`, updatedAt: new Date().toISOString(), screens: serviceRequest.screens.map(screen => ({ ...screen, fields: screen.fields.map(field => ({ ...field })) })) },
    { ...jobSeeker, id: `${prefix}_homecare_job_seeker`, name: `${brand} Homecare Job Seeker Registration`, updatedAt: new Date().toISOString(), screens: jobSeeker.screens.map(screen => ({ ...screen, fields: screen.fields.map(field => ({ ...field })) })) },
  ]
}

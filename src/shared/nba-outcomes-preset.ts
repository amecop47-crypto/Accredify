import type { POItem, PSOItem, PerformanceIndicator } from './types'

export const NBA_OUTCOMES_PRESET_ID = 'comp_eng_modified_11po_2pso_2026'
export const NBA_OUTCOMES_PRESET_DEPARTMENT = 'Department of Computer Engineering'
export const NBA_OUTCOMES_PRESET_LABEL =
  'Modified 11 POs, 2 PSOs & 114 Performance Indicators (Computer Engineering)'

/**
 * Official competency statements keyed by competency code prefix (verbatim from the Computer Engineering 11-PO / 2-PSO document).
 */
export const OUTCOME_COMPETENCY_TITLES: Readonly<Record<string, string>> = {
  '1.1': 'Demonstrate competence in applying mathematical concepts and methods to engineering problems.',
  '1.2': 'Demonstrate competence in applying natural science and engineering fundamentals.',
  '1.3': 'Demonstrate competence in applying computing and information science concepts.',
  '1.4': 'Demonstrate competence in applying specialized engineering knowledge.',
  '2.1': 'Demonstrate ability to identify and formulate complex engineering problems.',
  '2.2': 'Demonstrate ability to review and critically evaluate relevant literature and information.',
  '2.3': 'Demonstrate ability to analyze complex engineering problems using appropriate methods.',
  '2.4': 'Demonstrate ability to reach substantiated conclusions considering sustainable development.',
  '3.1': 'Demonstrate ability to define design requirements for complex engineering problems.',
  '3.2': 'Demonstrate ability to generate creative and alternative design solutions.',
  '3.3': 'Demonstrate ability to select and develop an appropriate engineering design.',
  '3.4':
    'Demonstrate ability to consider whole-life, health, safety, carbon, cultural, societal and environmental aspects in design.',
  '4.1': 'Demonstrate ability to formulate and plan investigations of complex engineering problems.',
  '4.2': 'Demonstrate ability to collect, model and analyse engineering data.',
  '4.3': 'Demonstrate ability to interpret investigation results and establish valid conclusions.',
  '5.1': 'Demonstrate ability to select appropriate engineering and IT tools.',
  '5.2': 'Demonstrate ability to apply modern engineering and IT tools effectively.',
  '5.3': 'Demonstrate ability to evaluate the results and limitations of engineering tools.',
  '6.1': 'Demonstrate ability to analyze societal and environmental impacts of engineering solutions.',
  '6.2': 'Demonstrate ability to evaluate engineering solutions from sustainability perspectives.',
  '6.3':
    'Demonstrate ability to consider health, safety, legal and cultural requirements in engineering practice.',
  '7.1': 'Demonstrate ability to recognize and apply ethical principles in engineering practice.',
  '7.2':
    'Demonstrate commitment to professional ethics, human values, diversity and inclusion.',
  '7.3': 'Demonstrate ability to comply with applicable national and international laws.',
  '8.1': 'Demonstrate ability to function effectively as an individual and team member.',
  '8.2': 'Demonstrate ability to collaborate effectively in diverse and multidisciplinary teams.',
  '8.3': 'Demonstrate ability to lead teams effectively when required.',
  '9.1': 'Demonstrate ability to comprehend and communicate technical information effectively.',
  '9.2':
    'Demonstrate ability to prepare effective engineering reports and documentation.',
  '9.3': 'Demonstrate ability to make effective and inclusive presentations.',
  '10.1': 'Demonstrate ability to apply engineering management principles.',
  '10.2':
    'Demonstrate ability to apply economic and financial principles in engineering decision-making.',
  '10.3': 'Demonstrate ability to manage engineering projects in multidisciplinary environments.',
  '11.1': 'Demonstrate ability and motivation for independent and life-long learning.',
  '11.2': 'Demonstrate ability to adapt to new and emerging technologies.',
  '11.3': 'Demonstrate ability to apply critical thinking in the context of technological change.',
  'PSO1.1':
    'Demonstrate competency in the design, development and maintenance of reliable and scalable software and hardware systems.',
  'PSO2.1':
    'Demonstrate competency in developing innovative, user-centric applications through the adoption and integration of emerging technologies.'
}

export const DEFAULT_MODIFIED_POS: readonly POItem[] = [
  {
    code: 'PO1',
    title: 'Engineering Knowledge',
    description:
      'Apply knowledge of mathematics, natural science, computing, engineering fundamentals and an engineering specialization to develop to the solution of complex engineering problems.'
  },
  {
    code: 'PO2',
    title: 'Problem Analysis',
    description:
      'Identify, formulate, review research literature and analyse complex engineering problems reaching substantiated conclusions with consideration for sustainable development.'
  },
  {
    code: 'PO3',
    title: 'Design / Development of Solutions',
    description:
      'Design creative solutions for complex engineering problems and design/develop systems/components/processes to meet identified needs with consideration for public health and safety, whole-life cost, net zero carbon, culture, society and environment as required.'
  },
  {
    code: 'PO4',
    title: 'Conduct Investigations of Complex Problems',
    description:
      'Conduct investigations of complex engineering problems using research-based knowledge including design of experiments, modelling, analysis & interpretation of data to provide valid conclusions.'
  },
  {
    code: 'PO5',
    title: 'Engineering Tool Usage',
    description:
      'Create, select and apply appropriate techniques, resources and modern engineering & IT tools, including prediction and modelling recognizing their limitations to solve complex engineering problems.'
  },
  {
    code: 'PO6',
    title: 'The Engineer and the world',
    description:
      'Analyse and evaluate societal and environmental aspects while solving complex engineering problems for its impact on sustainability with reference to economy, health, safety, legal framework, culture and environment.'
  },
  {
    code: 'PO7',
    title: 'Ethics',
    description:
      'Apply ethical principles and commit to professional ethics, human values, diversity and inclusion; adhere to national & international laws.'
  },
  {
    code: 'PO8',
    title: 'Individual and Collaborative Team work',
    description:
      'Function effectively as an individual, and as a member or leader in diverse/multi-disciplinary teams.'
  },
  {
    code: 'PO9',
    title: 'Communication',
    description:
      'Communicate effectively and inclusively within the engineering community and society at large, such as being able to comprehend and write effective reports and design documentation, make effective presentations considering cultural, language, and learning differences.'
  },
  {
    code: 'PO10',
    title: 'Project Management and Finance',
    description:
      "Apply knowledge and understanding of engineering management principles and economic decision-making and apply these to one's own work, as a member and leader in a team, and to manage projects and in multidisciplinary environments."
  },
  {
    code: 'PO11',
    title: 'Lifelong Learning',
    description:
      'Recognize the need for and have the preparation and ability for i) independent and life-long learning ii) adaptability to new and emerging technologies and iii) critical thinking in the broadest context of technological change.'
  }
]

export const DEFAULT_MODIFIED_PSOS: readonly PSOItem[] = [
  {
    code: 'PSO1',
    title: '',
    description:
      'Graduates will be able to design, develop, and maintain reliable, scalable software and hardware systems.'
  },
  {
    code: 'PSO2',
    title: '',
    description:
      'Graduates will proficiently create advanced applications that integrate cutting-edge technology to effectively meet diverse user needs.'
  }
]

export const DEFAULT_MODIFIED_PIS: readonly PerformanceIndicator[] = [
  // PO1 (12 PIs — 1.4.4 in source document is blank and omitted)
  {
    code: '1.1.1',
    po_code: 'PO1',
    description:
      'Apply mathematical techniques, numerical methods, statistics and relevant computational methods to solve engineering problems.'
  },
  {
    code: '1.1.2',
    po_code: 'PO1',
    description: 'Formulate mathematical models representing engineering systems or processes.'
  },
  {
    code: '1.1.3',
    po_code: 'PO1',
    description: 'Interpret mathematical results and relate them to engineering requirements.'
  },
  {
    code: '1.2.1',
    po_code: 'PO1',
    description: 'Apply relevant principles of natural sciences to explain engineering phenomena.'
  },
  {
    code: '1.2.2',
    po_code: 'PO1',
    description: 'Apply engineering fundamentals to formulate solutions to engineering problems.'
  },
  {
    code: '1.2.3',
    po_code: 'PO1',
    description:
      'Relate scientific principles and engineering concepts to practical engineering applications.'
  },
  {
    code: '1.3.1',
    po_code: 'PO1',
    description: 'Apply computational and information-processing concepts to engineering problems.'
  },
  {
    code: '1.3.2',
    po_code: 'PO1',
    description: 'Use appropriate computational methods for analysis, modelling or simulation.'
  },
  {
    code: '1.3.3',
    po_code: 'PO1',
    description: 'Interpret and validate computational results in an engineering context.'
  },
  {
    code: '1.4.1',
    po_code: 'PO1',
    description: 'Apply specialized engineering concepts to complex engineering problems.'
  },
  {
    code: '1.4.2',
    po_code: 'PO1',
    description: 'Integrate knowledge from different engineering domains to address complex problems.'
  },
  {
    code: '1.4.3',
    po_code: 'PO1',
    description: 'Apply appropriate engineering principles to develop technically sound solutions.'
  },

  // PO2 (12 PIs)
  {
    code: '2.1.1',
    po_code: 'PO2',
    description: 'Identify and define the engineering problem, objectives and scope.'
  },
  {
    code: '2.1.2',
    po_code: 'PO2',
    description: 'Identify relevant constraints, assumptions and requirements.'
  },
  {
    code: '2.1.3',
    po_code: 'PO2',
    description:
      'Formulate the problem using appropriate engineering principles, models or methodologies.'
  },
  {
    code: '2.2.1',
    po_code: 'PO2',
    description:
      'Identify and review relevant technical literature, standards and reliable information sources.'
  },
  {
    code: '2.2.2',
    po_code: 'PO2',
    description:
      'Compare alternative approaches reported in literature and identify their strengths and limitations.'
  },
  {
    code: '2.2.3',
    po_code: 'PO2',
    description: 'Use evidence from literature to support problem formulation and solution approaches.'
  },
  {
    code: '2.3.1',
    po_code: 'PO2',
    description:
      'Apply appropriate analytical, computational or engineering methods to investigate the problem.'
  },
  {
    code: '2.3.2',
    po_code: 'PO2',
    description: 'Identify relationships among variables, constraints and system parameters.'
  },
  {
    code: '2.3.3',
    po_code: 'PO2',
    description: 'Evaluate alternative solutions based on appropriate technical criteria.'
  },
  {
    code: '2.4.1',
    po_code: 'PO2',
    description: 'Interpret analytical results using appropriate evidence and assumptions.'
  },
  {
    code: '2.4.2',
    po_code: 'PO2',
    description: 'Justify conclusions based on engineering analysis and available evidence.'
  },
  {
    code: '2.4.3',
    po_code: 'PO2',
    description: 'Consider sustainability implications while evaluating engineering alternatives.'
  },

  // PO3 (12 PIs)
  {
    code: '3.1.1',
    po_code: 'PO3',
    description: 'Define design objectives, functional requirements and constraints.'
  },
  {
    code: '3.1.2',
    po_code: 'PO3',
    description: 'Identify stakeholder needs and relevant technical requirements.'
  },
  {
    code: '3.1.3',
    po_code: 'PO3',
    description: 'Establish appropriate criteria and specifications for evaluating design solutions.'
  },
  {
    code: '3.2.1',
    po_code: 'PO3',
    description: 'Generate multiple feasible design alternatives using appropriate engineering methods.'
  },
  {
    code: '3.2.2',
    po_code: 'PO3',
    description: 'Apply creative approaches to develop innovative engineering solutions.'
  },
  {
    code: '3.2.3',
    po_code: 'PO3',
    description: 'Compare alternative designs against identified requirements and constraints.'
  },
  {
    code: '3.3.1',
    po_code: 'PO3',
    description: 'Select an appropriate design based on technical, economic and functional considerations.'
  },
  {
    code: '3.3.2',
    po_code: 'PO3',
    description: 'Develop systems, components or processes that satisfy specified requirements.'
  },
  {
    code: '3.3.3',
    po_code: 'PO3',
    description: 'Validate the design against relevant performance criteria and constraints.'
  },
  {
    code: '3.4.1',
    po_code: 'PO3',
    description: 'Incorporate public health and safety requirements into engineering designs.'
  },
  {
    code: '3.4.2',
    po_code: 'PO3',
    description: 'Evaluate whole-life cost and environmental impacts of design alternatives.'
  },
  {
    code: '3.4.3',
    po_code: 'PO3',
    description:
      'Consider net-zero carbon, cultural, societal and environmental requirements in design decisions.'
  },

  // PO4 (9 PIs)
  {
    code: '4.1.1',
    po_code: 'PO4',
    description: 'Define investigation objectives, scope, variables and appropriate research questions.'
  },
  {
    code: '4.1.2',
    po_code: 'PO4',
    description: 'Select appropriate research methods, experimental procedures or modelling approaches.'
  },
  {
    code: '4.1.3',
    po_code: 'PO4',
    description:
      'Design experiments or investigations considering appropriate controls, constraints and resources.'
  },
  {
    code: '4.2.1',
    po_code: 'PO4',
    description: 'Collect reliable and relevant data using appropriate experimental or computational methods.'
  },
  {
    code: '4.2.2',
    po_code: 'PO4',
    description: 'Apply suitable statistical, analytical, computational or modelling techniques to analyze data.'
  },
  {
    code: '4.2.3',
    po_code: 'PO4',
    description: 'Identify trends, relationships, uncertainties and limitations in the data.'
  },
  {
    code: '4.3.1',
    po_code: 'PO4',
    description: 'Interpret experimental, analytical or modelling results using appropriate evidence.'
  },
  {
    code: '4.3.2',
    po_code: 'PO4',
    description: 'Compare results with theoretical, experimental or published findings.'
  },
  {
    code: '4.3.3',
    po_code: 'PO4',
    description: 'Draw valid conclusions consistent with the investigation objectives and evidence.'
  },

  // PO5 (9 PIs)
  {
    code: '5.1.1',
    po_code: 'PO5',
    description: 'Identify appropriate engineering, computational and IT tools for a given problem.'
  },
  {
    code: '5.1.2',
    po_code: 'PO5',
    description: 'Select tools based on their capabilities, suitability and limitations.'
  },
  {
    code: '5.1.3',
    po_code: 'PO5',
    description: 'Select appropriate tools for modelling, simulation, prediction, analysis or design.'
  },
  {
    code: '5.2.1',
    po_code: 'PO5',
    description: 'Apply appropriate software, computational and engineering tools to solve complex problems.'
  },
  {
    code: '5.2.2',
    po_code: 'PO5',
    description: 'Develop, adapt or configure tools for specific engineering applications.'
  },
  {
    code: '5.2.3',
    po_code: 'PO5',
    description: 'Use modern tools for prediction, modelling, simulation and engineering analysis.'
  },
  {
    code: '5.3.1',
    po_code: 'PO5',
    description: 'Interpret results obtained using engineering and IT tools.'
  },
  {
    code: '5.3.2',
    po_code: 'PO5',
    description: 'Evaluate accuracy, reliability and limitations of tools and models.'
  },
  {
    code: '5.3.3',
    po_code: 'PO5',
    description: 'Recognize situations where tool outputs require engineering judgement or validation.'
  },

  // PO6 (9 PIs)
  {
    code: '6.1.1',
    po_code: 'PO6',
    description: 'Identify societal, cultural and environmental factors associated with engineering activities.'
  },
  {
    code: '6.1.2',
    po_code: 'PO6',
    description: 'Analyze the potential impact of engineering solutions on society and the environment.'
  },
  {
    code: '6.1.3',
    po_code: 'PO6',
    description: 'Evaluate positive and negative consequences of engineering decisions on stakeholders.'
  },
  {
    code: '6.2.1',
    po_code: 'PO6',
    description:
      'Evaluate engineering alternatives considering economic, environmental and social sustainability.'
  },
  {
    code: '6.2.2',
    po_code: 'PO6',
    description:
      'Consider resource efficiency, environmental protection and long-term sustainability in engineering decisions.'
  },
  {
    code: '6.2.3',
    po_code: 'PO6',
    description: 'Assess whole-life impacts and trade-offs associated with engineering solutions.'
  },
  {
    code: '6.3.1',
    po_code: 'PO6',
    description: 'Identify health and safety implications of engineering activities.'
  },
  {
    code: '6.3.2',
    po_code: 'PO6',
    description: 'Consider applicable legal and regulatory requirements while developing engineering solutions.'
  },
  {
    code: '6.3.3',
    po_code: 'PO6',
    description: 'Incorporate cultural and societal considerations into engineering decisions.'
  },

  // PO7 (9 PIs)
  {
    code: '7.1.1',
    po_code: 'PO7',
    description: 'Identify ethical issues and conflicts arising in engineering practice.'
  },
  {
    code: '7.1.2',
    po_code: 'PO7',
    description: 'Apply appropriate ethical principles to resolve professional situations.'
  },
  {
    code: '7.1.3',
    po_code: 'PO7',
    description: 'Justify engineering decisions based on professional and ethical responsibilities.'
  },
  {
    code: '7.2.1',
    po_code: 'PO7',
    description: 'Demonstrate respect for human values and professional responsibilities.'
  },
  {
    code: '7.2.2',
    po_code: 'PO7',
    description: 'Recognize and address issues related to diversity, equity and inclusion.'
  },
  {
    code: '7.2.3',
    po_code: 'PO7',
    description: 'Demonstrate professional integrity, fairness and respect for different perspectives.'
  },
  {
    code: '7.3.1',
    po_code: 'PO7',
    description: 'Identify relevant laws, regulations, codes and professional standards.'
  },
  {
    code: '7.3.2',
    po_code: 'PO7',
    description: 'Apply legal and regulatory requirements to engineering activities.'
  },
  {
    code: '7.3.3',
    po_code: 'PO7',
    description: 'Evaluate the consequences of non-compliance with applicable laws and professional obligations.'
  },

  // PO8 (9 PIs)
  {
    code: '8.1.1',
    po_code: 'PO8',
    description: 'Perform assigned responsibilities effectively within a team.'
  },
  {
    code: '8.1.2',
    po_code: 'PO8',
    description: 'Demonstrate accountability for individual contributions and deliverables.'
  },
  {
    code: '8.1.3',
    po_code: 'PO8',
    description: 'Respect diverse perspectives, roles and contributions of team members.'
  },
  {
    code: '8.2.1',
    po_code: 'PO8',
    description:
      'Collaborate with members having different disciplinary, cultural and professional backgrounds.'
  },
  {
    code: '8.2.2',
    po_code: 'PO8',
    description: 'Contribute constructively to team discussions and decision-making.'
  },
  {
    code: '8.2.3',
    po_code: 'PO8',
    description: 'Resolve interpersonal and task-related conflicts constructively.'
  },
  {
    code: '8.3.1',
    po_code: 'PO8',
    description: 'Organize and coordinate team activities to achieve common objectives.'
  },
  {
    code: '8.3.2',
    po_code: 'PO8',
    description: 'Delegate responsibilities appropriately and facilitate participation of team members.'
  },
  {
    code: '8.3.3',
    po_code: 'PO8',
    description: 'Demonstrate leadership, problem-solving and decision-making in team situations.'
  },

  // PO9 (9 PIs)
  {
    code: '9.1.1',
    po_code: 'PO9',
    description: 'Comprehend technical, non-technical and engineering information from appropriate sources.'
  },
  {
    code: '9.1.2',
    po_code: 'PO9',
    description: 'Communicate engineering concepts accurately using appropriate terminology.'
  },
  {
    code: '9.1.3',
    po_code: 'PO9',
    description: 'Adapt communication to the intended audience and context.'
  },
  {
    code: '9.2.1',
    po_code: 'PO9',
    description: 'Prepare clear, coherent and technically appropriate engineering reports.'
  },
  {
    code: '9.2.2',
    po_code: 'PO9',
    description: 'Prepare effective design documentation, specifications and supporting technical documents.'
  },
  {
    code: '9.2.3',
    po_code: 'PO9',
    description: 'Organize information logically using appropriate figures, tables, diagrams and references.'
  },
  {
    code: '9.3.1',
    po_code: 'PO9',
    description: 'Deliver structured and effective oral presentations using appropriate visual aids.'
  },
  {
    code: '9.3.2',
    po_code: 'PO9',
    description: 'Communicate effectively considering cultural, language and learning differences.'
  },
  {
    code: '9.3.3',
    po_code: 'PO9',
    description: 'Respond appropriately to questions, feedback and diverse audience needs.'
  },

  // PO10 (9 PIs)
  {
    code: '10.1.1',
    po_code: 'PO10',
    description: 'Identify objectives, resources, activities and constraints associated with engineering projects.'
  },
  {
    code: '10.1.2',
    po_code: 'PO10',
    description: 'Apply appropriate planning, organizing and coordination techniques.'
  },
  {
    code: '10.1.3',
    po_code: 'PO10',
    description: 'Monitor project activities with respect to time, resources, quality and scope.'
  },
  {
    code: '10.2.1',
    po_code: 'PO10',
    description: 'Identify relevant costs and benefits associated with engineering alternatives.'
  },
  {
    code: '10.2.2',
    po_code: 'PO10',
    description: 'Apply appropriate economic and financial analysis methods to engineering decisions.'
  },
  {
    code: '10.2.3',
    po_code: 'PO10',
    description: 'Evaluate alternatives considering cost, value, resources and economic feasibility.'
  },
  {
    code: '10.3.1',
    po_code: 'PO10',
    description: 'Prepare appropriate project schedules, resource plans and milestones.'
  },
  {
    code: '10.3.2',
    po_code: 'PO10',
    description: 'Manage project risks, resources and deliverables within defined constraints.'
  },
  {
    code: '10.3.3',
    po_code: 'PO10',
    description: 'Coordinate multidisciplinary activities to achieve project objectives.'
  },

  // PO11 (9 PIs)
  {
    code: '11.1.1',
    po_code: 'PO11',
    description: 'Identify gaps in knowledge and skills relevant to professional development.'
  },
  {
    code: '11.1.2',
    po_code: 'PO11',
    description: 'Identify and access appropriate sources for acquiring new knowledge.'
  },
  {
    code: '11.1.3',
    po_code: 'PO11',
    description: 'Independently acquire and apply new knowledge to engineering problems.'
  },
  {
    code: '11.2.1',
    po_code: 'PO11',
    description: 'Identify emerging technologies relevant to the engineering discipline.'
  },
  {
    code: '11.2.2',
    po_code: 'PO11',
    description: 'Evaluate the applicability, benefits and limitations of new technologies.'
  },
  {
    code: '11.2.3',
    po_code: 'PO11',
    description: 'Adapt existing knowledge and skills to use new and emerging technologies.'
  },
  {
    code: '11.3.1',
    po_code: 'PO11',
    description: 'Critically evaluate technical information, claims and alternatives.'
  },
  {
    code: '11.3.2',
    po_code: 'PO11',
    description: 'Analyze the implications and limitations of technological developments.'
  },
  {
    code: '11.3.3',
    po_code: 'PO11',
    description:
      'Form reasoned judgements considering evidence, uncertainty and broader technological consequences.'
  },

  // PSO1 (3 PIs)
  {
    code: 'PSO1.1.1',
    po_code: 'PSO1',
    description:
      'Design software and hardware architectures based on functional and non-functional system requirements.'
  },
  {
    code: 'PSO1.1.2',
    po_code: 'PSO1',
    description:
      'Develop and integrate software and hardware components using appropriate engineering principles, tools and techniques.'
  },
  {
    code: 'PSO1.1.3',
    po_code: 'PSO1',
    description:
      'Evaluate, optimize and maintain systems to ensure reliability, scalability and performance.'
  },

  // PSO2 (3 PIs)
  {
    code: 'PSO2.1.1',
    po_code: 'PSO2',
    description:
      'Analyse diverse user needs and identify appropriate emerging technologies to address application requirements.'
  },
  {
    code: 'PSO2.1.2',
    po_code: 'PSO2',
    description:
      'Develop advanced applications by integrating emerging technologies, frameworks and computational techniques.'
  },
  {
    code: 'PSO2.1.3',
    po_code: 'PSO2',
    description:
      'Evaluate and refine applications with respect to usability, functionality and effectiveness in addressing user needs.'
  }
]

export interface OutcomeSeedBundle {
  poList: POItem[]
  psoList: PSOItem[]
  piList: PerformanceIndicator[]
}

/**
 * Returns fresh cloned arrays of the built-in 11 POs, 2 PSOs, and 114 Performance Indicators.
 */
export function buildDefaultOutcomesSeed(): OutcomeSeedBundle {
  return {
    poList: DEFAULT_MODIFIED_POS.map((item) => ({ ...item })),
    psoList: DEFAULT_MODIFIED_PSOS.map((item) => ({ ...item })),
    piList: DEFAULT_MODIFIED_PIS.map((item) => ({ ...item }))
  }
}

/**
 * Populates missing POs/PSOs or Performance Indicators from the built-in preset
 * without overwriting faculty customizations already saved on a course.
 */
export function withOutcomeDefaults(input?: {
  poList?: POItem[] | null
  psoList?: PSOItem[] | null
  piList?: PerformanceIndicator[] | null
}): OutcomeSeedBundle & { seededOutcomes: boolean; seededPis: boolean } {
  const defaults = buildDefaultOutcomesSeed()
  const existingPos = Array.isArray(input?.poList) ? input.poList : []
  const existingPsos = Array.isArray(input?.psoList) ? input.psoList : []
  const existingPis = Array.isArray(input?.piList) ? input.piList : []

  const needsOutcomes = existingPos.length === 0 && existingPsos.length === 0
  const needsPis = existingPis.length === 0

  return {
    poList: needsOutcomes ? defaults.poList : existingPos,
    psoList: needsOutcomes ? defaults.psoList : existingPsos,
    piList: needsPis ? defaults.piList : existingPis,
    seededOutcomes: needsOutcomes,
    seededPis: needsPis
  }
}

/**
 * Returns true if the supplied outcome lists match the built-in 11-PO / 2-PSO / 114-PI preset.
 */
export function isUsingStandardOutcomePreset(
  poList: POItem[],
  psoList: PSOItem[],
  piList: PerformanceIndicator[]
): boolean {
  if (
    poList.length !== DEFAULT_MODIFIED_POS.length ||
    psoList.length !== DEFAULT_MODIFIED_PSOS.length ||
    piList.length !== DEFAULT_MODIFIED_PIS.length
  ) {
    return false
  }
  const posMatch = DEFAULT_MODIFIED_POS.every(
    (def, idx) =>
      poList[idx]?.code === def.code &&
      poList[idx]?.title === def.title &&
      poList[idx]?.description === def.description
  )
  const psosMatch = DEFAULT_MODIFIED_PSOS.every(
    (def, idx) =>
      psoList[idx]?.code === def.code &&
      psoList[idx]?.description === def.description
  )
  const pisMatch = DEFAULT_MODIFIED_PIS.every(
    (def, idx) =>
      piList[idx]?.code === def.code &&
      piList[idx]?.po_code === def.po_code &&
      piList[idx]?.description === def.description
  )
  return posMatch && psosMatch && pisMatch
}

export interface CompetencyGroup {
  competencyCode: string
  competencyTitle: string | null
  indicators: Array<{ index: number; item: PerformanceIndicator }>
}

/**
 * Extracts the competency code prefix for a PI code (e.g., "1.1.1" -> "1.1", "PSO1.1.2" -> "PSO1.1").
 */
export function getCompetencyCodeForPi(piCode: string): string {
  const clean = piCode.trim()
  const parts = clean.split('.')
  return parts.length >= 3 ? parts.slice(0, -1).join('.') : clean || 'General'
}

/**
 * Returns the competency code and full statement for a PI code if known.
 */
export function getCompetencyForPi(
  piCode: string
): { competencyCode: string; statement: string } | null {
  const competencyCode = getCompetencyCodeForPi(piCode)
  const statement = OUTCOME_COMPETENCY_TITLES[competencyCode]
  if (!statement) return null
  return { competencyCode, statement }
}

/**
 * Groups Performance Indicators belonging to an Outcome (PO or PSO) by competency prefix
 * (e.g., "1.1" for 1.1.1..1.1.3, or "PSO1.1" for PSO1.1.1..PSO1.1.3).
 */
export function groupOutcomeIndicators(
  outcomeCode: string,
  piList: PerformanceIndicator[]
): CompetencyGroup[] {
  const groups = new Map<string, CompetencyGroup>()
  const normalizedOutcome = outcomeCode.trim().toUpperCase()

  piList.forEach((item, index) => {
    if (item.po_code.trim().toUpperCase() !== normalizedOutcome) return
    const competencyCode = getCompetencyCodeForPi(item.code)
    let group = groups.get(competencyCode)
    if (!group) {
      group = {
        competencyCode,
        competencyTitle: OUTCOME_COMPETENCY_TITLES[competencyCode] ?? null,
        indicators: []
      }
      groups.set(competencyCode, group)
    }
    group.indicators.push({ index, item })
  })

  return Array.from(groups.values())
}

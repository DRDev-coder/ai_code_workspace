const state = {
    project: null
};

export function setProject(project) {
    state.project = project;
}

export function getProject() {
    return state.project;
}

export function clearProject() {
    state.project = null;
}

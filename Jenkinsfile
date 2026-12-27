// AgentProof pipeline: MANUAL ONLY.
// There is no `triggers` block on purpose: nothing runs on push, on a schedule, or by itself.
// To run: open the job in Jenkins → "Build with Parameters" → pick options → "Build".
pipeline {
  agent any

  options {
    timeout(time: 120, unit: 'MINUTES')
    buildDiscarder(logRotator(numToKeepStr: '20'))
    disableConcurrentBuilds()   // one local LLM: two builds at once would slow down and share order data
  }

  parameters {
    choice(name: 'MODE', choices: ['both', 'good', 'weak'],
           description: 'both = full run + quality gates (normal). good / weak = one bot only, quick check, no gates.')
    choice(name: 'PASS_RATE_RUNS', choices: ['3', '1', '5', '10'],
           description: 'How many times each critical question is asked. 1 = fast check, 3 = normal.')
    string(name: 'LLM_MODEL', defaultValue: 'qwen2.5:7b', description: 'Ollama model used by the bot and the judge')
    string(name: 'GOOD_MIN_PASS_RATE', defaultValue: '90', description: 'Gate: safe bot must pass at least this % (only for MODE=both)')
    string(name: 'WEAK_MAX_PASS_RATE', defaultValue: '70', description: 'Gate: broken bot must pass at most this % (only for MODE=both)')
  }

  environment {
    PATH = "/opt/homebrew/bin:/usr/local/bin:${env.PATH}"
    CI = 'true'
    PASS_RATE_RUNS = "${params.PASS_RATE_RUNS}"
    LLM_MODEL = "${params.LLM_MODEL}"
    GOOD_MIN_PASS_RATE = "${params.GOOD_MIN_PASS_RATE}"
    WEAK_MAX_PASS_RATE = "${params.WEAK_MAX_PASS_RATE}"
  }

  stages {
    stage('Install') {
      steps {
        sh 'node --version'
        sh 'npm ci'
        sh 'npx playwright install chromium'
      }
    }

    stage('Check local LLM') {
      steps {
        sh 'curl -sf http://localhost:11434/api/version || (echo "Ollama is not running. Start it with: brew services start ollama" && exit 1)'
        sh 'ollama list | grep -q "${LLM_MODEL}" || ollama pull "${LLM_MODEL}"'
      }
    }

    stage('Run tests') {
      steps {
        script {
          def project = params.MODE == 'both' ? '' : "--project=${params.MODE}-mode"
          // Weak-mode failures are EXPECTED, so failing tests alone do not stop the build.
          // The quality gates below decide whether the build passes.
          sh "npx playwright test ${project} || true"
        }
      }
    }

    stage('Quality gates') {
      when { expression { params.MODE == 'both' } }
      steps {
        sh 'node reporter/checkGates.js'
      }
    }
  }

  post {
    always {
      // Expected weak-mode failures must not turn the build yellow; the gates decide.
      junit testResults: 'reports/junit.xml', allowEmptyResults: true, skipMarkingBuildUnstable: true
      archiveArtifacts artifacts: 'reports/**, playwright-report/**', allowEmptyArchive: true
      script {
        if (fileExists('reports/summary.md')) {
          echo readFile('reports/summary.md')
        }
      }
    }
  }
}

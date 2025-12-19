pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract PrivateDAOCoIAudit is ZamaEthereumConfig {
    
    // Encrypted voting data structure
    struct VotingData {
        address voter;                  
        euint32 encryptedVote;          
        uint256 proposalId;             
        uint256 timestamp;              
        bool conflictDetected;          
    }
    
    // Proposal information structure
    struct Proposal {
        string title;                   
        uint256 startTime;               
        uint256 endTime;                 
        bool active;                     
    }
    
    // Mapping of proposal IDs to proposal details
    mapping(uint256 => Proposal) public proposals;
    
    // Mapping of voter addresses to their encrypted voting data
    mapping(address => VotingData) public votingData;
    
    // List of all voters
    address[] public voters;
    
    // Event for new proposal creation
    event ProposalCreated(uint256 indexed proposalId, string title);
    
    // Event for vote submission
    event VoteSubmitted(address indexed voter, uint256 indexed proposalId);
    
    // Event for conflict detection
    event ConflictDetected(address indexed voter1, address indexed voter2, uint256 indexed proposalId);
    
    constructor() ZamaEthereumConfig() {
    }
    
    // Create a new voting proposal
    function createProposal(
        uint256 proposalId,
        string calldata title,
        uint256 startTime,
        uint256 endTime
    ) external {
        require(proposals[proposalId].startTime == 0, "Proposal already exists");
        require(startTime < endTime, "Invalid time range");
        require(block.timestamp < endTime, "Proposal end time must be in the future");
        
        proposals[proposalId] = Proposal({
            title: title,
            startTime: startTime,
            endTime: endTime,
            active: true
        });
        
        emit ProposalCreated(proposalId, title);
    }
    
    // Submit an encrypted vote for a proposal
    function submitVote(
        uint256 proposalId,
        externalEuint32 encryptedVote,
        bytes calldata inputProof
    ) external {
        require(proposals[proposalId].active, "Proposal is not active");
        require(block.timestamp >= proposals[proposalId].startTime && block.timestamp <= proposals[proposalId].endTime, "Voting period has ended");
        require(!votingData[msg.sender].conflictDetected, "Voter has been flagged for conflict");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedVote, inputProof)), "Invalid encrypted input");
        
        votingData[msg.sender] = VotingData({
            voter: msg.sender,
            encryptedVote: FHE.fromExternal(encryptedVote, inputProof),
            proposalId: proposalId,
            timestamp: block.timestamp,
            conflictDetected: false
        });
        
        FHE.allowThis(votingData[msg.sender].encryptedVote);
        FHE.makePubliclyDecryptable(votingData[msg.sender].encryptedVote);
        
        voters.push(msg.sender);
        
        emit VoteSubmitted(msg.sender, proposalId);
    }
    
    // Detect potential conflicts of interest between voters
    function detectConflicts() external {
        for (uint i = 0; i < voters.length; i++) {
            for (uint j = i + 1; j < voters.length; j++) {
                if (!votingData[voters[i]].conflictDetected && !votingData[voters[j]].conflictDetected) {
                    if (FHE.eq(votingData[voters[i]].encryptedVote, votingData[voters[j]].encryptedVote)) {
                        votingData[voters[i]].conflictDetected = true;
                        votingData[voters[j]].conflictDetected = true;
                        
                        emit ConflictDetected(voters[i], voters[j], votingData[voters[i]].proposalId);
                    }
                }
            }
        }
    }
    
    // Get encrypted vote for a specific voter
    function getEncryptedVote(address voter) external view returns (euint32) {
        require(votingData[voter].voter != address(0), "Voter does not exist");
        return votingData[voter].encryptedVote;
    }
    
    // Get all voters
    function getAllVoters() external view returns (address[] memory) {
        return voters;
    }
    
    // Check if the contract is available
    function isAvailable() public pure returns (bool) {
        return true;
    }
}